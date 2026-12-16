// Broadcast sending: queues recipients, then sends them at a safe pace once a minute-ish tick.
import { checkSpendLimit, priceOf, spentInMonth } from "../billing/index.js";
import { prisma } from "../db/prisma.js";
import { logger } from "../lib/logger.js";
import type { MessagingConnection } from "../messaging/types.js";
import { notifyUsers } from "../notifications/index.js";
import { publish } from "../realtime/events.js";
import { deliverStoredMessage } from "../worker/send.js";
import { isIgnored, leadBlockReason, nextOpen, startOfLocalDay, withStopLine } from "./rules.js";

/** Sends per minute per business. */
export const BROADCAST_PER_MINUTE = 20;
export const TICK_SECONDS = 15;
const PER_TICK = Math.max(1, Math.round((BROADCAST_PER_MINUTE * TICK_SECONDS) / 60));
const CHUNK = 1000;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const gap = () => (process.env.SEND_TYPING_DELAY === "off" ? 0 : 1000 + Math.random() * 2000);

/** Leads a broadcast may go to: opted in, on WhatsApp, not opted out. */
export const eligibleWhere = (businessId: string, listId: string | null) => ({
  businessId,
  optIn: "OPTED_IN" as const,
  noWhatsApp: false,
  status: { not: "OPTED_OUT" as const },
  ...(listId ? { listMembers: { some: { listId } } } : {}),
});

/** Add every eligible lead as a pending recipient. Returns how many. */
export async function queueRecipients(businessId: string, broadcastId: string, listId: string | null): Promise<number> {
  let cursor: string | undefined;
  let total = 0;
  for (;;) {
    const leads = await prisma.lead.findMany({
      where: eligibleWhere(businessId, listId),
      select: { id: true },
      orderBy: { id: "asc" },
      take: CHUNK,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    });
    if (leads.length === 0) break;
    await prisma.broadcastRecipient.createMany({ data: leads.map((l) => ({ broadcastId, leadId: l.id })), skipDuplicates: true });
    total += leads.length;
    cursor = leads[leads.length - 1].id;
    if (leads.length < CHUNK) break;
  }
  return total;
}

let running = false;

/** One pass: start due scheduled broadcasts, then send a few messages for each one that is sending. */
export async function runBroadcasts(getConn: (businessId: string) => MessagingConnection | undefined, now = new Date(), perTick = PER_TICK): Promise<number> {
  if (running) return 0;
  running = true;
  let sent = 0;
  try {
    const started = await prisma.broadcast.updateManyAndReturn({
      where: { state: "DRAFT", scheduledAt: { lte: now } },
      data: { state: "SENDING", startedAt: now },
      select: { businessId: true },
    });
    for (const b of started) publish(b.businessId, { type: "broadcast.updated" });

    const active = await prisma.broadcast.findMany({ where: { state: "SENDING" }, select: { id: true } });
    for (const { id } of active) {
      try {
        sent += await sendSome(id, getConn, now, perTick);
      } catch (err) {
        logger.error({ id, err: String(err) }, "broadcast pass failed");
      }
    }
  } finally {
    running = false;
  }
  return sent;
}

async function sendSome(broadcastId: string, getConn: (businessId: string) => MessagingConnection | undefined, now: Date, perTick: number): Promise<number> {
  const b = await prisma.broadcast.findUnique({ where: { id: broadcastId } });
  if (!b || b.state !== "SENDING") return 0;
  const { businessId } = b;
  const settings = await prisma.businessSettings.findUniqueOrThrow({ where: { businessId } });
  const conn = getConn(businessId);
  if (!conn || conn.status().state !== "CONNECTED") return 0;
  if (nextOpen(now, settings) > now) return 0;

  // Caps: hourly and daily across all of this business's broadcasts.
  const sentSince = (since: Date) => prisma.broadcastRecipient.count({ where: { broadcast: { businessId }, state: "SENT", sentAt: { gte: since } } });
  const hourly = settings.broadcastHourlyCap - (await sentSince(new Date(now.getTime() - 3_600_000)));
  const daily = settings.broadcastDailyCap - (await sentSince(startOfLocalDay(now, settings.timezone)));
  const room = Math.min(perTick, hourly, daily);
  if (room <= 0) return 0;

  const pending = await prisma.broadcastRecipient.findMany({
    where: { broadcastId, state: "PENDING" },
    orderBy: { id: "asc" },
    take: room,
    include: { lead: { include: { conversation: true } } },
  });
  let sent = 0;
  const text = withStopLine(b.text, settings.stopLine);
  const unit = priceOf("BROADCAST");

  for (const r of pending) {
    // Spending limit set to block: stop here and tell the owner.
    if (settings.spendLimitMinor && settings.spendLimitAction === "BLOCK" && (await spentInMonth(businessId)) + unit > settings.spendLimitMinor) {
      await prisma.broadcast.update({ where: { id: broadcastId }, data: { state: "PAUSED" } });
      await checkSpendLimit(businessId);
      publish(businessId, { type: "broadcast.updated" });
      return sent;
    }
    const skip = async (error: string) => {
      await prisma.broadcastRecipient.update({ where: { id: r.id }, data: { state: "FAILED", error } });
    };
    const blocked = leadBlockReason(r.lead);
    if (blocked) {
      await skip(blocked);
      continue;
    }
    const conversation = r.lead.conversation;
    if (!conversation) {
      await skip("No conversation for this contact");
      continue;
    }
    if (await isIgnored(conversation.id)) {
      await skip("No reply to their last 3 messages from you");
      continue;
    }
    const message = await prisma.message.create({
      data: { businessId, conversationId: conversation.id, direction: "OUTBOUND", senderType: "AUTOMATION", text, sendState: "PENDING", costCategory: "BROADCAST", costMinor: unit },
    });
    const ok = await deliverStoredMessage(conn, businessId, message.id, { typing: false });
    if (ok) {
      sent++;
      await prisma.conversation.update({ where: { id: conversation.id }, data: { lastMessageAt: new Date() } });
      await prisma.broadcastRecipient.update({ where: { id: r.id }, data: { state: "SENT", messageId: message.id, sentAt: new Date() } });
    } else {
      const failed = await prisma.message.findUnique({ where: { id: message.id }, select: { error: true } });
      // A failed send costs nothing.
      await prisma.message.update({ where: { id: message.id }, data: { costMinor: 0 } });
      await prisma.broadcastRecipient.update({ where: { id: r.id }, data: { state: "FAILED", messageId: message.id, error: failed?.error ?? "Could not send" } });
      if (/not.*(on|registered).*whatsapp|exists/i.test(failed?.error ?? "")) await prisma.lead.update({ where: { id: r.leadId }, data: { noWhatsApp: true } });
    }
    publish(businessId, { type: "broadcast.updated" });
    await sleep(gap());
  }

  if ((await prisma.broadcastRecipient.count({ where: { broadcastId, state: "PENDING" } })) === 0) await finish(broadcastId);
  await checkSpendLimit(businessId).catch((err) => logger.warn({ err: String(err) }, "spend check failed"));
  return sent;
}

async function finish(broadcastId: string) {
  const b = await prisma.broadcast.findUniqueOrThrow({ where: { id: broadcastId } });
  const [sent, cost] = await Promise.all([
    prisma.broadcastRecipient.count({ where: { broadcastId, state: "SENT" } }),
    prisma.message.aggregate({ _sum: { costMinor: true }, where: { id: { in: (await prisma.broadcastRecipient.findMany({ where: { broadcastId, messageId: { not: null } }, select: { messageId: true } })).map((r) => r.messageId!) } } }),
  ]);
  const state = sent > 0 ? "DONE" : "FAILED";
  await prisma.broadcast.update({ where: { id: broadcastId }, data: { state, finishedAt: new Date(), costMinor: cost._sum.costMinor ?? 0 } });
  publish(b.businessId, { type: "broadcast.updated" });
  if (b.createdById) {
    await notifyUsers(b.businessId, [b.createdById], {
      type: "BROADCAST_DONE",
      text: state === "DONE" ? `"${b.name}" finished: sent to ${sent.toLocaleString()} contact${sent === 1 ? "" : "s"}` : `"${b.name}" couldn't be sent to anyone`,
    });
  }
}

