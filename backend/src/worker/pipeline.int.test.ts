import { beforeEach, describe, expect, it } from "vitest";
import { prisma } from "../db/prisma.js";
import type { InboundMessage } from "../messaging/types.js";
import { createBusiness, resetDb } from "../../test/db.js";
import { fakeConnection, jobs } from "../../test/fakes.js";
import { handleInbound } from "./inbound.js";
import { processConversation } from "./process.js";
import { runRetention } from "./retention.js";

const CHAT = "2348031234567@s.whatsapp.net";
let seq = 0;
const inbound = (text: string, over: Partial<InboundMessage> = {}): InboundMessage => ({
  providerMessageId: `in-${++seq}`,
  fromMe: false,
  chatId: CHAT,
  phone: "+2348031234567",
  profileName: "Ada",
  referral: null,
  messageType: "text",
  text,
  receivedAt: new Date(Date.now() + seq), // strictly increasing
  ...over,
});

/** Store a message, then run the processing job it scheduled (as the worker would). */
async function receive(businessId: string, conn: ReturnType<typeof fakeConnection>["conn"], text: string, over: Partial<InboundMessage> = {}) {
  const before = jobs.length;
  await handleInbound(businessId, inbound(text, over));
  for (const job of jobs.slice(before).filter((j) => j.queue === "inbound-process")) {
    await processConversation(job.data, () => conn);
  }
}

const conversationOf = (businessId: string) =>
  prisma.conversation.findFirstOrThrow({ where: { businessId }, include: { lead: true } });

beforeEach(resetDb);

describe("inbound pipeline", () => {
  it("answers a course question with the founder's reply and records everything", async () => {
    const b = await createBusiness();
    const { conn, sent } = fakeConnection();
    await receive(b.id, conn, "Hello! Can I get more info on your Data Analytics Training? How Do I Register?");

    expect(sent).toHaveLength(1);
    expect(sent[0].chatId).toBe(CHAT);
    expect(sent[0].text).toContain("Data Analytics Training");
    expect(sent[0].text).toContain("https://skillboostafrica.com/data");

    const c = await conversationOf(b.id);
    expect(c.lead).toMatchObject({ phone: "+2348031234567", profileName: "Ada", status: "ENGAGED", source: "WhatsApp" });
    expect(c.lead.interests).toEqual(["Data Analytics Training"]);
    const messages = await prisma.message.findMany({ where: { conversationId: c.id }, orderBy: { createdAt: "asc" } });
    expect(messages.map((m) => [m.direction, m.senderType, m.sendState])).toEqual([
      ["INBOUND", "CUSTOMER", "RECEIVED"],
      ["OUTBOUND", "AUTOMATION", "SENT"],
    ]);
    const log = await prisma.replyLog.findFirstOrThrow({ where: { conversationId: c.id } });
    expect(log).toMatchObject({ kind: "REPLY", matchedKeyword: "data analytics", suppressed: false });
  });

  it("does not resend the same reply inside the cooldown", async () => {
    const b = await createBusiness();
    const { conn, sent } = fakeConnection();
    await receive(b.id, conn, "data analytics");
    await receive(b.id, conn, "data analytics please");
    expect(sent).toHaveLength(1);
    expect(await prisma.replyLog.count({ where: { businessId: b.id, suppressed: true } })).toBe(1);
  });

  it("stores a duplicate provider event once and schedules one job", async () => {
    const b = await createBusiness();
    const msg = inbound("cyber security");
    await handleInbound(b.id, msg);
    await handleInbound(b.id, msg);
    expect(await prisma.message.count({ where: { businessId: b.id } })).toBe(1);
    expect(jobs.filter((j) => j.queue === "inbound-process")).toHaveLength(1);
  });

  it("stores 100 distinct messages, all linked to the right business", async () => {
    const b = await createBusiness();
    const other = await createBusiness("Other");
    for (let i = 0; i < 100; i++) {
      await handleInbound(i % 2 ? b.id : other.id, inbound(`message ${i}`, { chatId: `23480${i}@s.whatsapp.net` }));
    }
    expect(await prisma.message.count({ where: { businessId: b.id } })).toBe(50);
    expect(await prisma.message.count({ where: { businessId: other.id } })).toBe(50);
    const mismatched = await prisma.message.count({ where: { conversation: { businessId: { not: b.id } }, businessId: b.id } });
    expect(mismatched).toBe(0);
  });

  it("groups rapid messages and answers them once", async () => {
    const b = await createBusiness();
    const { conn, sent } = fakeConnection();
    const before = jobs.length;
    await handleInbound(b.id, inbound("hi"));
    await handleInbound(b.id, inbound("I want to learn web development"));
    const scheduled = jobs.slice(before);
    expect(scheduled).toHaveLength(2);
    for (const j of scheduled) await processConversation(j.data, () => conn); // first is skipped
    expect(sent).toHaveLength(1);
    expect(sent[0].text).toContain("Web Development Training");
  });

  it("sends the menu, then hands off when still not understood", async () => {
    const b = await createBusiness();
    const { conn, sent } = fakeConnection();
    await receive(b.id, conn, "what time do you close?");
    expect(sent[0].text).toContain("1. Data Analytics");
    expect(sent[0].text).toContain("5. Basic Computer Training");

    await receive(b.id, conn, "are you open on sunday");
    expect(sent).toHaveLength(2);
    const c = await conversationOf(b.id);
    expect(c.mode).toBe("NEEDS_PERSON");
    expect(c.handoffReason).toBe("Message not understood after the menu was sent");
    expect(await prisma.replyLog.count({ where: { businessId: b.id, unmatched: true } })).toBe(2);
  });

  it("answers a menu number", async () => {
    const b = await createBusiness();
    const { conn, sent } = fakeConnection();
    await receive(b.id, conn, "hello");
    await receive(b.id, conn, "2");
    expect(sent[1].text).toContain("Cybersecurity Training");
  });

  it("hands off on request and then stays quiet", async () => {
    const b = await createBusiness();
    const { conn, sent } = fakeConnection();
    await receive(b.id, conn, "I have paid for the data analytics course");
    expect(sent).toHaveLength(1);
    expect(sent[0].text).toContain("A member of our team will get back to you");
    const c = await conversationOf(b.id);
    expect(c.mode).toBe("NEEDS_PERSON");
    const event = await prisma.conversationEvent.findFirstOrThrow({ where: { conversationId: c.id } });
    expect(event.type).toBe("HANDOFF_REQUESTED");

    await receive(b.id, conn, "data analytics");
    expect(sent).toHaveLength(1); // paused: no automated reply
  });

  it("opts a customer out and stops replying", async () => {
    const b = await createBusiness();
    const { conn, sent } = fakeConnection();
    await receive(b.id, conn, "STOP");
    expect(sent).toHaveLength(0);
    const c = await conversationOf(b.id);
    expect(c.lead).toMatchObject({ status: "OPTED_OUT", statusSetByAutomation: true });
    await receive(b.id, conn, "data analytics");
    expect(sent).toHaveLength(0);
  });

  it("hands media to a person", async () => {
    const b = await createBusiness();
    const { conn, sent } = fakeConnection();
    await receive(b.id, conn, "[image]", { messageType: "unsupported" });
    expect(sent).toHaveLength(0);
    expect((await conversationOf(b.id)).handoffReason).toBe("Sent a image");
  });

  it("records a reply typed on the business phone and pauses auto-reply", async () => {
    const b = await createBusiness();
    const { conn, sent } = fakeConnection();
    await receive(b.id, conn, "hi");
    const before = jobs.length;
    await handleInbound(b.id, inbound("Hi Ada, this is Tunde from Skillboost", { fromMe: true, profileName: null }));
    expect(jobs.length).toBe(before); // nothing to match
    const c = await conversationOf(b.id);
    expect(c.mode).toBe("HUMAN");
    const staffMsg = await prisma.message.findFirstOrThrow({ where: { conversationId: c.id, senderType: "USER" } });
    expect(staffMsg).toMatchObject({ direction: "OUTBOUND", sendState: "SENT", sentById: null });

    await receive(b.id, conn, "data analytics");
    expect(sent).toHaveLength(1); // only the menu from earlier
  });

  it("marks failed sends and lets the same reply go out later", async () => {
    const b = await createBusiness();
    const failing = fakeConnection({ fail: true });
    await receive(b.id, failing.conn, "data analytics");
    const failed = await prisma.message.findFirstOrThrow({ where: { businessId: b.id, direction: "OUTBOUND" } });
    expect(failed.sendState).toBe("FAILED");
    expect(failed.error).toBe("socket closed");

    const ok = fakeConnection();
    await receive(b.id, ok.conn, "data analytics");
    expect(ok.sent).toHaveLength(1); // failed send didn't start the cooldown
  }, 30_000);

  it("detects the lead source from an ad referral or the owner's phrase rules", async () => {
    const b = await createBusiness();
    await prisma.businessSettings.update({ where: { businessId: b.id }, data: { sourceRules: [{ phrase: "instagram", source: "Instagram bio link" }] } });
    await handleInbound(b.id, inbound("Hi, I saw your page on Instagram", { chatId: "1@s.whatsapp.net" }));
    await handleInbound(b.id, inbound("Hello", { chatId: "2@s.whatsapp.net", referral: "Facebook ad: December cohort" }));
    const leads = await prisma.lead.findMany({ where: { businessId: b.id }, orderBy: { whatsappId: "asc" } });
    expect(leads.map((l) => l.source)).toEqual(["Instagram bio link", "Facebook ad: December cohort"]);
  });

  it("closed hours with AWAY_ONLY sends the away message once", async () => {
    const b = await createBusiness();
    const allClosed = { mon: null, tue: null, wed: null, thu: null, fri: null, sat: null, sun: null };
    await prisma.businessSettings.update({
      where: { businessId: b.id },
      data: { businessHoursEnabled: true, businessHours: allClosed, afterHoursMode: "AWAY_ONLY" },
    });
    const { conn, sent } = fakeConnection();
    await receive(b.id, conn, "data analytics");
    await receive(b.id, conn, "cybersecurity");
    expect(sent).toHaveLength(1);
    expect(sent[0].text).toContain("currently closed");
  });

  it("closed hours with REPLIES_CONTINUE still sends course replies", async () => {
    const b = await createBusiness();
    const allClosed = { mon: null, tue: null, wed: null, thu: null, fri: null, sat: null, sun: null };
    await prisma.businessSettings.update({ where: { businessId: b.id }, data: { businessHoursEnabled: true, businessHours: allClosed } });
    const { conn, sent } = fakeConnection();
    await receive(b.id, conn, "data analytics");
    expect(sent[0].text).toContain("Data Analytics Training");
    await receive(b.id, conn, "speak to someone");
    expect(sent[1].text).toContain("currently closed");
  });

  it("reopens a closed conversation when the customer writes again", async () => {
    const b = await createBusiness();
    const { conn } = fakeConnection();
    await receive(b.id, conn, "hi");
    const c = await conversationOf(b.id);
    await prisma.conversation.update({ where: { id: c.id }, data: { closedAt: new Date() } });
    await receive(b.id, conn, "data analytics");
    expect((await conversationOf(b.id)).closedAt).toBeNull();
  });
});

describe("retention", () => {
  it("deletes messages older than the retention period only", async () => {
    const b = await createBusiness();
    await handleInbound(b.id, inbound("old", { receivedAt: new Date(Date.now() - 100 * 86_400_000) }));
    await handleInbound(b.id, inbound("new"));
    const result = await runRetention();
    expect(result.find((r) => r.businessId === b.id)?.deleted).toBe(1);
    const left = await prisma.message.findMany({ where: { businessId: b.id } });
    expect(left.map((m) => m.text)).toEqual(["new"]);
    expect(await prisma.lead.count({ where: { businessId: b.id } })).toBe(1);
  });
});
