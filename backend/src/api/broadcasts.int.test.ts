import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import { prisma } from "../db/prisma.js";
import { addMember, createBusiness, createUser, resetDb } from "../../test/db.js";
import { fakeConnection } from "../../test/fakes.js";
import { runBroadcasts } from "../scheduling/broadcasts.js";
import { handleInbound } from "../worker/inbound.js";
import { createApp } from "./app.js";

const app = createApp();
beforeEach(resetDb);

async function setup(contacts = 5) {
  const business = await createBusiness("Skillboost");
  const owner = await createUser("Owner");
  const manager = await createUser("Manager");
  const staff = await createUser("Staff");
  await addMember(business.id, owner.id, "OWNER");
  await addMember(business.id, manager.id, "MANAGER");
  await addMember(business.id, staff.id, "STAFF");
  const list = await prisma.contactList.create({ data: { businessId: business.id, name: "November" } });
  const leads = [];
  for (let i = 0; i < contacts; i++) {
    const lead = await prisma.lead.create({
      data: {
        businessId: business.id,
        whatsappId: `23480300001${String(i).padStart(2, "0")}@s.whatsapp.net`,
        phone: `+23480300001${String(i).padStart(2, "0")}`,
        name: `C${i}`,
        conversation: { create: { businessId: business.id } },
        listMembers: { create: { listId: list.id } },
      },
    });
    leads.push(lead);
  }
  const login = async (email: string) => {
    const a = request.agent(app);
    await a.post("/auth/login").send({ email, password: "password123" }).expect(200);
    return a;
  };
  return { business, list, leads, base: `/businesses/${business.id}`, owner: await login(owner.email), manager: await login(manager.email), staff: await login(staff.email), users: { owner, manager } };
}
type T = Awaited<ReturnType<typeof setup>>;
const body = (t: T, over = {}) => ({ name: "November offer", text: "Our offer ends Friday. Reply STOP to opt out.", listId: t.list.id, ...over });

describe("broadcast API", () => {
  it("is for owners and managers", async () => {
    const t = await setup();
    await t.staff.get(`${t.base}/broadcasts`).expect(403);
    await t.manager.get(`${t.base}/broadcasts`).expect(200);
  });

  it("estimates recipients, cost, duration and what's left of the limit", async () => {
    const t = await setup(4);
    await prisma.lead.update({ where: { id: t.leads[0].id }, data: { optIn: "UNKNOWN" } });
    await prisma.lead.update({ where: { id: t.leads[1].id }, data: { optIn: "OPTED_OUT", status: "OPTED_OUT" } });
    const est = await t.owner.post(`${t.base}/broadcasts/estimate`).send({ listId: t.list.id }).expect(200);
    expect(est.body).toEqual({ recipients: 2, skippedOptedOut: 1, skippedNoOptIn: 1, costMinor: 17200, currency: "NGN", durationMinutes: 1, remainingAfterMinor: null });
    await t.owner.put(`${t.base}/billing/limit`).send({ limitMinor: 100000 }).expect(200);
    const again = await t.owner.post(`${t.base}/broadcasts/estimate`).send({ listId: null }).expect(200);
    expect(again.body.remainingAfterMinor).toBe(100000 - 17200);
    await t.owner.post(`${t.base}/broadcasts/estimate`).send({ listId: "nope" }).expect(400);
  });

  it("validates the text, the list and who's opted in", async () => {
    const t = await setup(2);
    const r = await t.owner.post(`${t.base}/broadcasts`).send(body(t, { text: "Big sale this week" })).expect(400);
    expect(r.body.error.message).toMatch(/^text:/);
    await t.owner.post(`${t.base}/broadcasts`).send(body(t, { scheduledAt: new Date(Date.now() - 1000).toISOString() })).expect(400);
    await prisma.lead.updateMany({ data: { optIn: "UNKNOWN" } });
    await t.owner.post(`${t.base}/broadcasts`).send(body(t)).expect(409);
  });

  it("refuses over-limit broadcasts when the limit blocks", async () => {
    const t = await setup(3);
    await t.owner.put(`${t.base}/billing/limit`).send({ limitMinor: 10000 }).expect(200);
    await t.owner.post(`${t.base}/broadcasts`).send(body(t)).expect(201); // warn only by default
    await prisma.businessSettings.update({ where: { businessId: t.business.id }, data: { spendLimitAction: "BLOCK" } });
    const r = await t.owner.post(`${t.base}/broadcasts`).send(body(t)).expect(409);
    expect(r.body.error.code).toBe("spend_limit");
  });

  it("only the owner sets the limit", async () => {
    const t = await setup(1);
    await t.manager.put(`${t.base}/billing/limit`).send({ limitMinor: 5 }).expect(403);
    await t.manager.get(`${t.base}/billing`).expect(200);
    await t.staff.get(`${t.base}/billing`).expect(403);
    const r = await t.owner.put(`${t.base}/billing/limit`).send({ limitMinor: null }).expect(200);
    expect(r.body.limitMinor).toBeNull();
  });
});

describe("broadcast sending", () => {
  it("sends to opted-in contacts, adds the STOP line, tracks counts, cost and replies, and notifies", async () => {
    const t = await setup(4);
    await prisma.lead.update({ where: { id: t.leads[3].id }, data: { optIn: "UNKNOWN" } });
    const created = await t.manager.post(`${t.base}/broadcasts`).send(body(t)).expect(201);
    expect(created.body).toMatchObject({ state: "SENDING", listName: "November", counts: { total: 3, sent: 0, failed: 0 } });

    const { conn, sent } = fakeConnection();
    expect(await runBroadcasts(() => conn, new Date(), 10)).toBe(3);
    expect(sent).toHaveLength(3);
    expect(sent.map((s) => s.chatId)).not.toContain(t.leads[3].whatsappId);

    const done = await t.manager.get(`${t.base}/broadcasts/${created.body.id}`).expect(200);
    expect(done.body).toMatchObject({ state: "DONE", costMinor: 3 * 8600, counts: { total: 3, sent: 3, failed: 0, replied: 0 } });
    expect(done.body.finishedAt).not.toBeNull();
    const note = await t.manager.get(`${t.base}/notifications`).expect(200);
    expect(note.body.items[0]).toMatchObject({ type: "BROADCAST_DONE" });

    // A customer replying counts, and the billing page shows the spend.
    await handleInbound(t.business.id, {
      providerMessageId: "in-1", fromMe: false, chatId: t.leads[0].whatsappId, phone: t.leads[0].phone, profileName: "C0",
      referral: null, messageType: "text", text: "Interested", receivedAt: new Date(),
    });
    expect((await t.manager.get(`${t.base}/broadcasts/${created.body.id}`)).body.counts.replied).toBe(1);
    const billing = await t.owner.get(`${t.base}/billing`).expect(200);
    expect(billing.body.spentMinor).toBe(3 * 8600);
    expect(billing.body.byCategory.find((c: { category: string }) => c.category === "BROADCAST")).toEqual({ category: "BROADCAST", messages: 3, costMinor: 25800 });
    expect(billing.body.daily).toEqual([{ date: new Date().toISOString().slice(0, 10), costMinor: 25800 }]);
  });

  it("sends in paced batches and can pause and resume", async () => {
    const t = await setup(5);
    const created = await t.owner.post(`${t.base}/broadcasts`).send(body(t)).expect(201);
    const { conn, sent } = fakeConnection();
    await runBroadcasts(() => conn, new Date(), 2);
    expect(sent).toHaveLength(2);
    await t.owner.post(`${t.base}/broadcasts/${created.body.id}/pause`).expect(200).then((r) => expect(r.body.state).toBe("PAUSED"));
    await runBroadcasts(() => conn, new Date(), 2);
    expect(sent).toHaveLength(2); // paused: nothing goes out
    await t.owner.post(`${t.base}/broadcasts/${created.body.id}/pause`).expect(409);
    await t.owner.post(`${t.base}/broadcasts/${created.body.id}/resume`).expect(200);
    await runBroadcasts(() => conn, new Date(), 10);
    expect(sent).toHaveLength(5);
    expect((await t.owner.get(`${t.base}/broadcasts/${created.body.id}`)).body.state).toBe("DONE");
    await t.owner.post(`${t.base}/broadcasts/${created.body.id}/resume`).expect(409);
  });

  it("starts a scheduled broadcast when its time comes", async () => {
    const t = await setup(2);
    const at = new Date(Date.now() + 3_600_000);
    const created = await t.owner.post(`${t.base}/broadcasts`).send(body(t, { scheduledAt: at.toISOString() })).expect(201);
    expect(created.body).toMatchObject({ state: "DRAFT", startedAt: null });
    const { conn, sent } = fakeConnection();
    await runBroadcasts(() => conn, new Date(), 10);
    expect(sent).toHaveLength(0);
    await runBroadcasts(() => conn, new Date(at.getTime() + 1000), 10);
    expect(sent).toHaveLength(2);
  });

  it("respects the hourly cap, opt-outs that happen mid-send, and the ignored rule", async () => {
    const t = await setup(5);
    await prisma.businessSettings.update({ where: { businessId: t.business.id }, data: { broadcastHourlyCap: 2 } });
    const created = await t.owner.post(`${t.base}/broadcasts`).send(body(t)).expect(201);
    const { conn, sent } = fakeConnection();
    await runBroadcasts(() => conn, new Date(), 10);
    expect(sent).toHaveLength(2);
    await runBroadcasts(() => conn, new Date(), 10);
    expect(sent).toHaveLength(2); // hour used up
    await runBroadcasts(() => conn, new Date(Date.now() + 3_700_000), 10); // an hour later

    const ids = new Set(sent.map((s) => s.chatId));
    expect(ids.size).toBe(sent.length);

    // Someone opts out while the broadcast is still running.
    const later = new Date(Date.now() + 7_300_000);
    await prisma.businessSettings.update({ where: { businessId: t.business.id }, data: { broadcastHourlyCap: 100 } });
    expect((await t.owner.get(`${t.base}/broadcasts/${created.body.id}`)).body.counts.sent).toBe(4);
    await prisma.lead.update({ where: { id: t.leads[0].id }, data: { optIn: "OPTED_OUT", status: "OPTED_OUT" } });
    await runBroadcasts(() => conn, later, 10);
    const detail = (await t.owner.get(`${t.base}/broadcasts/${created.body.id}`)).body;
    expect(detail.state).toBe("DONE");
    expect(detail.counts.sent + detail.counts.failed).toBe(5);
  });

  it("skips people who haven't replied to their last 3 messages", async () => {
    const t = await setup(2);
    const conv = await prisma.conversation.findFirstOrThrow({ where: { leadId: t.leads[0].id } });
    for (let i = 0; i < 3; i++) {
      await prisma.message.create({ data: { businessId: t.business.id, conversationId: conv.id, direction: "OUTBOUND", senderType: "AUTOMATION", text: "x", sendState: "SENT", costCategory: "BROADCAST" } });
    }
    const created = await t.owner.post(`${t.base}/broadcasts`).send(body(t)).expect(201);
    const { conn, sent } = fakeConnection();
    await runBroadcasts(() => conn, new Date(), 10);
    expect(sent.map((s) => s.chatId)).toEqual([t.leads[1].whatsappId]);
    expect((await t.owner.get(`${t.base}/broadcasts/${created.body.id}`)).body.counts).toMatchObject({ sent: 1, failed: 1 });
  });

  it("pauses when the spending limit blocks and tells the owner; fails when nothing sends", async () => {
    const t = await setup(3);
    const created = await t.owner.post(`${t.base}/broadcasts`).send(body(t)).expect(201);
    await prisma.businessSettings.update({ where: { businessId: t.business.id }, data: { spendLimitMinor: 9000, spendLimitAction: "BLOCK" } });
    const { conn, sent } = fakeConnection();
    await runBroadcasts(() => conn, new Date(), 10);
    expect(sent).toHaveLength(1); // 8,600 fits under 9,000; the next would not
    expect((await t.owner.get(`${t.base}/broadcasts/${created.body.id}`)).body.state).toBe("PAUSED");
    const notes = await t.owner.get(`${t.base}/notifications`).expect(200);
    expect(notes.body.items.some((n: { type: string }) => n.type === "SPEND_LIMIT")).toBe(true);

    const t3 = await setup(1);
    const b = await t3.owner.post(`${t3.base}/broadcasts`).send(body(t3)).expect(201);
    const broken = fakeConnection({ fail: true });
    await runBroadcasts(() => broken.conn, new Date(), 10);
    const d = (await t3.owner.get(`${t3.base}/broadcasts/${b.body.id}`)).body;
    expect(d).toMatchObject({ state: "FAILED", costMinor: 0, counts: { sent: 0, failed: 1 } });
  });

  it("warns at 80% of the limit once", async () => {
    const t = await setup(4);
    await t.owner.put(`${t.base}/billing/limit`).send({ limitMinor: 40000 }).expect(200);
    await t.owner.post(`${t.base}/broadcasts`).send(body(t)).expect(201);
    const { conn } = fakeConnection();
    await runBroadcasts(() => conn, new Date(), 10);
    await runBroadcasts(() => conn, new Date(), 10);
    const notes = (await t.owner.get(`${t.base}/notifications`)).body.items.filter((n: { type: string }) => n.type === "SPEND_LIMIT");
    expect(notes).toHaveLength(1);
    expect(notes[0].text).toMatch(/80%/);
  });
});
