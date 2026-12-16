import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import { prisma } from "../db/prisma.js";
import { addMember, createBusiness, createUser, resetDb } from "../../test/db.js";
import { fakeConnection } from "../../test/fakes.js";
import { runDueScheduled } from "../scheduling/dispatcher.js";
import { handleInbound } from "../worker/inbound.js";
import { createApp } from "./app.js";

const app = createApp();
beforeEach(resetDb);

const inMinutes = (m: number) => new Date(Date.now() + m * 60_000).toISOString();

async function setup() {
  const business = await createBusiness("Skillboost");
  const owner = await createUser("Owner");
  const staff = await createUser("Staff");
  await addMember(business.id, owner.id, "OWNER");
  await addMember(business.id, staff.id, "STAFF");
  const lead = await prisma.lead.create({
    data: { businessId: business.id, whatsappId: "2348030000101@s.whatsapp.net", phone: "+2348030000101", name: "Ifeoma", conversation: { create: { businessId: business.id } } },
    include: { conversation: true },
  });
  const login = async (email: string) => {
    const a = request.agent(app);
    await a.post("/auth/login").send({ email, password: "password123" }).expect(200);
    return a;
  };
  return { business, lead, base: `/businesses/${business.id}`, owner: await login(owner.email), staff: await login(staff.email) };
}

/** Make a scheduled message that is already due. */
async function due(t: Awaited<ReturnType<typeof setup>>, text = "Hi, still interested?") {
  const row = await prisma.scheduledMessage.create({
    data: { businessId: t.business.id, leadId: t.lead.id, conversationId: t.lead.conversation!.id, text, sendAt: new Date(Date.now() - 1000) },
  });
  return row.id;
}

describe("scheduled follow-ups API", () => {
  it("creates, lists, edits and cancels", async () => {
    const t = await setup();
    const make = (over = {}) => t.staff.post(`${t.base}/scheduled`).send({ leadId: t.lead.id, text: "Just checking in", sendAt: inMinutes(60), ...over });

    await make({ sendAt: inMinutes(2) }).expect(400).then((r) => expect(r.body.error.message).toMatch(/^sendAt:/));
    await make({ sendAt: inMinutes(61 * 24 * 60) }).expect(400);
    await make({ text: "" }).expect(400);
    const created = await make().expect(201);
    expect(created.body).toMatchObject({ leadName: "Ifeoma", text: "Just checking in", state: "SCHEDULED", cancelReason: null, conversationId: t.lead.conversation!.id });
    expect(created.body.createdBy.name).toBe("Staff");

    const list = await t.staff.get(`${t.base}/scheduled?state=SCHEDULED&leadId=${t.lead.id}`).expect(200);
    expect(list.body.items).toHaveLength(1);

    const edited = await t.staff.patch(`${t.base}/scheduled/${created.body.id}`).send({ text: "Updated" }).expect(200);
    expect(edited.body.text).toBe("Updated");
    const cancelled = await t.staff.post(`${t.base}/scheduled/${created.body.id}/cancel`).expect(200);
    expect(cancelled.body).toMatchObject({ state: "CANCELLED", cancelReason: "BY_USER" });
    await t.staff.patch(`${t.base}/scheduled/${created.body.id}`).send({ text: "x" }).expect(409);
    await t.staff.post(`${t.base}/scheduled/${created.body.id}/cancel`).expect(409);
  });

  it("refuses leads that can't be messaged, saying why", async () => {
    const t = await setup();
    const post = () => t.staff.post(`${t.base}/scheduled`).send({ leadId: t.lead.id, text: "Hello", sendAt: inMinutes(60) });
    for (const [data, message] of [
      [{ optIn: "UNKNOWN" }, /haven't opted in/],
      [{ optIn: "OPTED_IN", status: "CONVERTED" }, /converted/],
      [{ status: "LOST" }, /lost/],
      [{ optIn: "OPTED_OUT", status: "OPTED_OUT" }, /opted out/],
    ] as const) {
      await prisma.lead.update({ where: { id: t.lead.id }, data });
      const r = await post().expect(409);
      expect(r.body.error.message).toMatch(message);
    }
    await t.staff.post(`${t.base}/scheduled`).send({ leadId: "nope", text: "Hello", sendAt: inMinutes(60) }).expect(404);
  });

  it("is cancelled by status changes, replies and opt-outs", async () => {
    const t = await setup();
    const make = async () => (await t.staff.post(`${t.base}/scheduled`).send({ leadId: t.lead.id, text: "Hello", sendAt: inMinutes(60) }).expect(201)).body.id as string;
    const state = async (id: string) => prisma.scheduledMessage.findUniqueOrThrow({ where: { id } });

    let id = await make();
    await t.staff.patch(`${t.base}/leads/${t.lead.id}`).send({ status: "CONVERTED" }).expect(200);
    expect(await state(id)).toMatchObject({ state: "CANCELLED", cancelReason: "CONVERTED" });

    await prisma.lead.update({ where: { id: t.lead.id }, data: { status: "ENGAGED" } });
    id = await make();
    await handleInbound(t.business.id, {
      providerMessageId: "in-1", fromMe: false, chatId: t.lead.whatsappId, phone: "+2348030000101", profileName: "Ifeoma",
      referral: null, messageType: "text", text: "Yes please", receivedAt: new Date(),
    });
    expect(await state(id)).toMatchObject({ state: "CANCELLED", cancelReason: "REPLIED" });

    id = await make();
    await t.staff.patch(`${t.base}/leads/${t.lead.id}`).send({ status: "OPTED_OUT" }).expect(200);
    expect(await state(id)).toMatchObject({ cancelReason: "OPTED_OUT" });
    expect((await prisma.lead.findUniqueOrThrow({ where: { id: t.lead.id } })).optIn).toBe("OPTED_OUT");
  });

  it("is permission checked", async () => {
    const t = await setup();
    const custom = await t.owner.post(`${t.base}/roles`).send({ name: "Viewer", permissions: ["followup:view"] }).expect(201);
    const user = await createUser("Viewer");
    await prisma.membership.create({ data: { businessId: t.business.id, userId: user.id, role: "CUSTOM", customRoleId: custom.body.id } });
    const viewer = request.agent(app);
    await viewer.post("/auth/login").send({ email: user.email, password: "password123" }).expect(200);
    await viewer.get(`${t.base}/scheduled`).expect(200);
    await viewer.post(`${t.base}/scheduled`).send({ leadId: t.lead.id, text: "Hi", sendAt: inMinutes(60) }).expect(403);
  });
});

describe("dispatcher", () => {
  it("sends a due follow-up with the STOP line and records it", async () => {
    const t = await setup();
    const id = await due(t);
    const { conn, sent } = fakeConnection();
    expect(await runDueScheduled(() => conn)).toBe(1);
    expect(sent).toHaveLength(1);
    expect(sent[0].text).toMatch(/^Hi, still interested\?\n\nReply STOP/);
    const row = await prisma.scheduledMessage.findUniqueOrThrow({ where: { id } });
    expect(row).toMatchObject({ state: "SENT" });
    expect(row.sentAt).not.toBeNull();
    const msg = await prisma.message.findUniqueOrThrow({ where: { id: row.messageId! } });
    expect(msg).toMatchObject({ senderType: "AUTOMATION", sendState: "SENT", costCategory: "FOLLOW_UP" });
    expect(await runDueScheduled(() => conn)).toBe(0); // nothing sends twice
  });

  it("doesn't add a second STOP line, and leaves future ones alone", async () => {
    const t = await setup();
    await due(t, "Offer ends soon. Reply STOP to opt out.");
    await prisma.scheduledMessage.create({ data: { businessId: t.business.id, leadId: t.lead.id, text: "Later", sendAt: new Date(Date.now() + 3_600_000) } });
    const { conn, sent } = fakeConnection();
    await runDueScheduled(() => conn);
    expect(sent.map((s) => s.text)).toEqual(["Offer ends soon. Reply STOP to opt out."]);
  });

  it("cancels when the lead can no longer be messaged", async () => {
    const t = await setup();
    const id = await due(t);
    await prisma.lead.update({ where: { id: t.lead.id }, data: { optIn: "OPTED_OUT", status: "OPTED_OUT" } });
    const { conn, sent } = fakeConnection();
    await runDueScheduled(() => conn);
    expect(sent).toHaveLength(0);
    expect(await prisma.scheduledMessage.findUniqueOrThrow({ where: { id } })).toMatchObject({ state: "CANCELLED", cancelReason: "OPTED_OUT" });
  });

  it("cancels as IGNORED after three business-started messages with no reply", async () => {
    const t = await setup();
    const conversationId = t.lead.conversation!.id;
    for (let i = 0; i < 3; i++) {
      await prisma.message.create({
        data: { businessId: t.business.id, conversationId, direction: "OUTBOUND", senderType: "AUTOMATION", text: "x", sendState: "SENT", costCategory: i === 1 ? "BROADCAST" : "FOLLOW_UP" },
      });
    }
    const id = await due(t);
    const { conn, sent } = fakeConnection();
    await runDueScheduled(() => conn);
    expect(sent).toHaveLength(0);
    expect(await prisma.scheduledMessage.findUniqueOrThrow({ where: { id } })).toMatchObject({ cancelReason: "IGNORED" });

    // A reply resets the count.
    await prisma.message.create({ data: { businessId: t.business.id, conversationId, direction: "INBOUND", senderType: "CUSTOMER", text: "ok", sendState: "SENT" } });
    await due(t);
    await runDueScheduled(() => conn);
    expect(sent).toHaveLength(1);
  });

  it("holds the rest for tomorrow when the daily cap is reached", async () => {
    const t = await setup();
    await prisma.businessSettings.update({ where: { businessId: t.business.id }, data: { followUpDailyCap: 1 } });
    const a = await due(t, "first");
    const b = await due(t, "second");
    const { conn, sent } = fakeConnection();
    await runDueScheduled(() => conn);
    expect(sent).toHaveLength(1);
    const second = await prisma.scheduledMessage.findUniqueOrThrow({ where: { id: b } });
    expect(second.state).toBe("SCHEDULED");
    expect(second.sendAt.getTime()).toBeGreaterThan(Date.now() + 60_000);
    expect((await prisma.scheduledMessage.findUniqueOrThrow({ where: { id: a } })).state).toBe("SENT");
  });

  it("waits for opening hours and for WhatsApp to be connected", async () => {
    const t = await setup();
    const id = await due(t);
    // Closed every day: nothing opens within 8 days, so it stays put.
    await prisma.businessSettings.update({
      where: { businessId: t.business.id },
      data: { businessHoursEnabled: true, businessHours: { mon: null, tue: null, wed: null, thu: null, fri: null, sat: null, sun: null } },
    });
    const { conn, sent } = fakeConnection();
    await runDueScheduled(() => conn);
    expect(sent).toHaveLength(0);

    await prisma.businessSettings.update({ where: { businessId: t.business.id }, data: { businessHoursEnabled: false } });
    await prisma.scheduledMessage.update({ where: { id }, data: { sendAt: new Date(Date.now() - 1000) } });
    await runDueScheduled(() => undefined);
    const row = await prisma.scheduledMessage.findUniqueOrThrow({ where: { id } });
    expect(row.state).toBe("SCHEDULED");
    expect(row.sendAt.getTime()).toBeGreaterThan(Date.now());
    await prisma.scheduledMessage.update({ where: { id }, data: { sendAt: new Date(Date.now() - 1000) } });
    await runDueScheduled(() => conn);
    expect(sent).toHaveLength(1);
  });

  it("marks it failed when sending fails", async () => {
    const t = await setup();
    const id = await due(t);
    const { conn } = fakeConnection({ fail: true });
    await runDueScheduled(() => conn);
    expect(await prisma.scheduledMessage.findUniqueOrThrow({ where: { id } })).toMatchObject({ state: "FAILED", sentAt: null });
  });
});
