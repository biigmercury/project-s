// Sends scheduled follow-ups when they are due. Runs inside the worker about once a minute.
import { prisma } from "../db/prisma.js";
import { logger } from "../lib/logger.js";
import type { MessagingConnection } from "../messaging/types.js";
import { publish } from "../realtime/events.js";
import { deliverStoredMessage } from "../worker/send.js";
import { priceOf } from "../billing/index.js";
import { isIgnored, leadBlockReason, nextOpen, startOfLocalDay, startOfNextLocalDay, withStopLine } from "./rules.js";

const BATCH = 25;
let running = false;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** A short random pause between sends so a batch doesn't go out in a burst. */
const jitter = () => (process.env.SEND_TYPING_DELAY === "off" ? 0 : 1000 + Math.random() * 3000);

/** Send every follow-up that is due. Returns how many were sent. */
export async function runDueScheduled(getConn: (businessId: string) => MessagingConnection | undefined, now = new Date()): Promise<number> {
  if (running) return 0;
  running = true;
  let sent = 0;
  try {
    const due = await prisma.scheduledMessage.findMany({
      where: { state: "SCHEDULED", sendAt: { lte: now } },
      orderBy: { sendAt: "asc" },
      take: BATCH,
      select: { id: true },
    });
    for (const { id } of due) {
      try {
        if (await sendOne(id, getConn, now)) {
          sent++;
          await sleep(jitter());
        }
      } catch (err) {
        logger.error({ id, err: String(err) }, "scheduled follow-up failed");
      }
    }
  } finally {
    running = false;
  }
  return sent;
}

async function sendOne(id: string, getConn: (businessId: string) => MessagingConnection | undefined, now: Date): Promise<boolean> {
  const s = await prisma.scheduledMessage.findUnique({
    where: { id },
    include: { lead: { include: { conversation: true } } },
  });
  if (!s || s.state !== "SCHEDULED") return false;
  const { businessId } = s;
  const settings = await prisma.businessSettings.findUniqueOrThrow({ where: { businessId } });
  const cancel = async (reason: "OPTED_OUT" | "CONVERTED" | "LOST" | "IGNORED" | "CAP_REACHED") => {
    await prisma.scheduledMessage.update({ where: { id }, data: { state: "CANCELLED", cancelReason: reason } });
    publish(businessId, { type: "scheduled.updated" });
    return false;
  };
  const defer = async (until: Date) => {
    await prisma.scheduledMessage.update({ where: { id }, data: { sendAt: until } });
    publish(businessId, { type: "scheduled.updated" });
    return false;
  };

  const { lead } = s;
  const blocked = leadBlockReason(lead);
  if (blocked) return cancel(lead.status === "CONVERTED" ? "CONVERTED" : lead.status === "LOST" ? "LOST" : "OPTED_OUT");
  const conversation = lead.conversation;
  if (!conversation) return cancel("OPTED_OUT");
  if (await isIgnored(conversation.id)) return cancel("IGNORED");

  // Wait for opening hours, and for tomorrow when today's cap is used up.
  const open = nextOpen(now, settings);
  if (open > now) return defer(open);
  const sentToday = await prisma.scheduledMessage.count({
    where: { businessId, state: "SENT", sentAt: { gte: startOfLocalDay(now, settings.timezone) } },
  });
  if (sentToday >= settings.followUpDailyCap) return defer(nextOpen(startOfNextLocalDay(now, settings.timezone), settings));

  const conn = getConn(businessId);
  if (!conn || conn.status().state !== "CONNECTED") return defer(new Date(now.getTime() + 5 * 60_000)); // try again soon

  const message = await prisma.message.create({
    data: {
      businessId,
      conversationId: conversation.id,
      direction: "OUTBOUND",
      senderType: "AUTOMATION",
      text: withStopLine(s.text, settings.stopLine),
      sendState: "PENDING",
      costCategory: "FOLLOW_UP",
      // Free while the customer wrote in the last 24 hours; a utility template otherwise.
      costMinor: conversation.lastInboundAt && now.getTime() - conversation.lastInboundAt.getTime() < 86_400_000 ? 0 : priceOf("FOLLOW_UP"),
    },
  });
  const ok = await deliverStoredMessage(conn, businessId, message.id, { typing: true });
  await prisma.scheduledMessage.update({
    where: { id },
    data: { state: ok ? "SENT" : "FAILED", sentAt: ok ? new Date() : null, messageId: message.id, conversationId: conversation.id },
  });
  if (!ok) await prisma.message.update({ where: { id: message.id }, data: { costMinor: 0 } });
  if (ok) await prisma.conversation.update({ where: { id: conversation.id }, data: { lastMessageAt: new Date() } });
  publish(businessId, { type: "message.created", conversationId: conversation.id, messageId: message.id });
  publish(businessId, { type: "scheduled.updated" });
  return ok;
}
