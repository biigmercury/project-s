import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import { prisma } from "../db/prisma.js";
import type { HistoryChat } from "../messaging/types.js";
import { addMember, createBusiness, createUser, resetDb } from "../../test/db.js";
import { jobs } from "../../test/fakes.js";
import { finishIdleSyncs, finishSync, ingestHistory } from "../sync/history.js";
import { createApp } from "./app.js";

const app = createApp();
beforeEach(resetDb);

async function setup(connected = true) {
  const business = await createBusiness("Skillboost");
  const owner = await createUser("Owner");
  const staff = await createUser("Staff");
  await addMember(business.id, owner.id, "OWNER");
  await addMember(business.id, staff.id, "STAFF");
  await prisma.whatsAppConnection.upsert({
    where: { businessId: business.id },
    create: { businessId: business.id, status: connected ? "CONNECTED" : "DISCONNECTED", phone: "+2348000000000" },
    update: { status: connected ? "CONNECTED" : "DISCONNECTED", phone: "+2348000000000" },
  });
  const login = async (email: string) => {
    const a = request.agent(app);
    await a.post("/auth/login").send({ email, password: "password123" }).expect(200);
    return a;
  };
  return { business, base: `/businesses/${business.id}`, owner: await login(owner.email), staff: await login(staff.email) };
}

let n = 0;
const chat = (phone: string, msgs: [boolean, string][]): HistoryChat => ({
  chatId: `${phone.slice(1)}@s.whatsapp.net`,
  phone,
  name: `Name ${phone.slice(-3)}`,
  messages: msgs.map(([fromMe, text], i) => ({ id: `h-${++n}`, fromMe, text, at: new Date(Date.now() - (msgs.length - i) * 3_600_000) })),
});

const CHATS = [
  chat("+2348030000001", [[false, "how much is it"], [true, "It is 50,000 naira"], [false, "I have paid, see receipt"], [true, "Payment received, welcome"]]),
  chat("+2348030000002", [[true, "offer ends friday"], [false, "stop"]]),
  chat("+2348030000003", [[false, "price?"], [true, "50k"], [false, "that's too expensive, not interested"]]),
  chat("+2348030000004", [[false, "zzz qqq"]]), // unsure
  chat("+2348030000005", [[true, "Hello, we have a new class"]]), // they never wrote
];

describe("chat sync API", () => {
  it("starts only for connection managers, and with consent for automatic sorting", async () => {
    const t = await setup();
    await t.staff.get(`${t.base}/sync`).expect(403);
    expect((await t.owner.get(`${t.base}/sync`).expect(200)).body).toMatchObject({ status: "NOT_STARTED", chatsFound: 0, needsReview: 0 });
    await t.owner.post(`${t.base}/sync`).send({ sortMode: "AUTOMATIC", consent: false }).expect(400);

    // Not linked yet is fine: the first scan then brings the history in.
    const off = await setup(false);
    await off.owner.post(`${off.base}/sync`).send({ sortMode: "MANUAL" }).expect(202);

    const r = await t.owner.post(`${t.base}/sync`).send({ sortMode: "AUTOMATIC", consent: true }).expect(202);
    expect(r.body).toMatchObject({ status: "SYNCING", sortMode: "AUTOMATIC" });
    expect(r.body.consentAt).not.toBeNull();
    expect(jobs.filter((j) => j.queue === "connection-commands").map((j) => j.data)).toEqual([
      { businessId: off.business.id, action: "relink" },
      { businessId: t.business.id, action: "relink" },
    ]);
    await t.owner.post(`${t.base}/sync`).send({ sortMode: "MANUAL" }).expect(409); // already running
  });

  it("MANUAL: imports chats as new leads without sorting them", async () => {
    const t = await setup();
    await t.owner.post(`${t.base}/sync`).send({ sortMode: "MANUAL" }).expect(202);
    await ingestHistory(t.business.id, CHATS);
    await finishSync(t.business.id);
    expect((await t.owner.get(`${t.base}/sync`)).body).toMatchObject({ status: "DONE", chatsFound: 5, chatsSorted: 0, needsReview: 0, consentAt: null });
    const leads = await prisma.lead.findMany({ where: { businessId: t.business.id }, orderBy: { phone: "asc" } });
    expect(leads.map((l) => l.status)).toEqual(Array(5).fill("NEW"));
    expect(leads.map((l) => l.optIn)).toEqual(["OPTED_IN", "OPTED_IN", "OPTED_IN", "OPTED_IN", "UNKNOWN"]);
    expect(leads[0]).toMatchObject({ source: "Chat sync", name: null, profileName: "Name 001" });
    // Old messages are stored for reading but never answered.
    const conv = await prisma.conversation.findFirstOrThrow({ where: { leadId: leads[0].id }, include: { messages: true } });
    expect(conv.messages).toHaveLength(4);
    expect(conv.processedUpTo).not.toBeNull();
    expect(jobs.filter((j) => j.queue === "inbound-process")).toHaveLength(0);
  });

  it("AUTOMATIC: sorts confident chats, sends unsure ones to review, and review sets the status", async () => {
    const t = await setup();
    await t.owner.post(`${t.base}/sync`).send({ sortMode: "AUTOMATIC", consent: true }).expect(202);
    await ingestHistory(t.business.id, CHATS.slice(0, 2));
    await ingestHistory(t.business.id, CHATS.slice(2)); // arrives in pieces
    await finishSync(t.business.id);

    const byPhone = async (p: string) => prisma.lead.findFirstOrThrow({ where: { businessId: t.business.id, phone: p } });
    expect(await byPhone("+2348030000001")).toMatchObject({ status: "CONVERTED", statusSetByAutomation: true });
    expect(await byPhone("+2348030000002")).toMatchObject({ status: "OPTED_OUT", optIn: "OPTED_OUT" });
    expect(await byPhone("+2348030000003")).toMatchObject({ status: "LOST" });
    expect(await byPhone("+2348030000004")).toMatchObject({ status: "NEW", needsReview: true, suggestedStatus: "NEW" });

    const status = (await t.owner.get(`${t.base}/sync`)).body;
    expect(status).toMatchObject({ status: "DONE", chatsFound: 5, chatsSorted: 5 });
    expect(status.needsReview).toBeGreaterThanOrEqual(1);

    const review = await t.owner.get(`${t.base}/sync/review`).expect(200);
    const item = review.body.items.find((i: { phone: string }) => i.phone === "+2348030000004");
    expect(item).toMatchObject({ suggestedStatus: "NEW", lastMessage: "zzz qqq" });
    expect(item.confidence).toBeLessThan(0.7);

    const after = await t.owner.post(`${t.base}/sync/review/${item.leadId}`).send({ status: "ENGAGED" }).expect(200);
    expect(after.body.needsReview).toBe(status.needsReview - 1);
    expect(await byPhone("+2348030000004")).toMatchObject({ status: "ENGAGED", needsReview: false, suggestedStatus: null, statusSetByAutomation: false });
    await t.owner.post(`${t.base}/sync/review/${item.leadId}`).send({ status: "LOST" }).expect(404); // no longer in review
  });

  it("leaves existing leads alone, ignores history nobody asked for, and finishes idle syncs", async () => {
    const t = await setup();
    await ingestHistory(t.business.id, CHATS); // no sync running
    expect(await prisma.lead.count()).toBe(0);

    const existing = await prisma.lead.create({
      data: { businessId: t.business.id, whatsappId: CHATS[0].chatId, phone: "+2348030000001", status: "ENGAGED", conversation: { create: { businessId: t.business.id } } },
    });
    await t.owner.post(`${t.base}/sync`).send({ sortMode: "AUTOMATIC", consent: true }).expect(202);
    await ingestHistory(t.business.id, CHATS.slice(0, 1));
    await prisma.chatSync.update({ where: { businessId: t.business.id }, data: { updatedAt: new Date(Date.now() - 10 * 60_000) } });
    await finishIdleSyncs();
    expect((await t.owner.get(`${t.base}/sync`)).body.status).toBe("DONE");
    expect(await prisma.lead.findUniqueOrThrow({ where: { id: existing.id } })).toMatchObject({ status: "ENGAGED", source: null });
    expect(await prisma.lead.count()).toBe(1);
  });
});

describe("opt-in from live messages and numbers", () => {
  it("lists the main number and refuses to add another", async () => {
    const t = await setup();
    await t.staff.get(`${t.base}/whatsapp/numbers`).expect(403);
    const r = await t.owner.get(`${t.base}/whatsapp/numbers`).expect(200);
    expect(r.body.items).toEqual([expect.objectContaining({ label: "Main number", phone: "+2348000000000", status: "CONNECTED", provider: "BAILEYS" })]);
    await t.owner.post(`${t.base}/whatsapp/numbers`).send({ label: "Sales" }).expect(409);
  });

  it("a person who writes in has opted in; one the business wrote to first has not, until they reply", async () => {
    const t = await setup();
    const { handleInbound } = await import("../worker/inbound.js");
    const msg = (chatId: string, fromMe: boolean, text: string) => ({
      providerMessageId: `m-${++n}`, fromMe, chatId, phone: `+${chatId.split("@")[0]}`, profileName: "X", referral: null, messageType: "text" as const, text, receivedAt: new Date(),
    });
    await handleInbound(t.business.id, msg("2348030000011@s.whatsapp.net", false, "hello"));
    await handleInbound(t.business.id, msg("2348030000012@s.whatsapp.net", true, "hi from the phone"));
    const get = (p: string) => prisma.lead.findFirstOrThrow({ where: { phone: p } });
    expect(await get("+2348030000011")).toMatchObject({ optIn: "OPTED_IN", optInSource: "Messaged first" });
    expect(await get("+2348030000012")).toMatchObject({ optIn: "UNKNOWN", optInSource: null });
    await handleInbound(t.business.id, msg("2348030000012@s.whatsapp.net", false, "yes please"));
    expect(await get("+2348030000012")).toMatchObject({ optIn: "OPTED_IN" });
  });
});
