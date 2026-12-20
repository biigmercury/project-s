// Chat sync: turn the chats WhatsApp shares when a phone is linked into leads, then sort them.
import { prisma } from "../db/prisma.js";
import { logger } from "../lib/logger.js";
import type { HistoryChat } from "../messaging/types.js";
import { publish } from "../realtime/events.js";
import { CONFIDENCE_THRESHOLD, sortChat } from "./sorter.js";

const KEEP_MESSAGES = 10; // only each chat's last messages are stored, enough to read and to sort
const SORT_CHUNK = 500;

/** Store a batch of chats. Called each time WhatsApp delivers a piece of history. */
export async function ingestHistory(businessId: string, chats: HistoryChat[]): Promise<void> {
  const sync = await prisma.chatSync.findUnique({ where: { businessId } });
  if (!sync || sync.status !== "SYNCING") return; // nobody asked for a sync: ignore the history
  let found = 0;

  for (const chat of chats) {
    const msgs = chat.messages.filter((m) => m.text.trim()).sort((a, b) => a.at.getTime() - b.at.getTime()).slice(-KEEP_MESSAGES);
    if (msgs.length === 0) continue;
    const first = msgs[0].at;
    const last = msgs[msgs.length - 1].at;
    const theyWroteFirst = msgs.some((m) => !m.fromMe);
    try {
      let lead = await prisma.lead.findUnique({ where: { businessId_whatsappId: { businessId, whatsappId: chat.chatId } }, include: { conversation: true } });
      if (!lead) {
        lead = await prisma.lead.create({
          data: {
            businessId,
            whatsappId: chat.chatId,
            phone: chat.phone,
            profileName: chat.name,
            source: "Chat sync",
            // They are an opted-in contact only if they have written to the business.
            optIn: theyWroteFirst ? "OPTED_IN" : "UNKNOWN",
            optInSource: theyWroteFirst ? "Messaged first (chat sync)" : null,
            optInAt: theyWroteFirst ? first : null,
            firstContactAt: first,
            lastMessageAt: last,
            conversation: { create: { businessId, mode: "AUTO", processedUpTo: new Date(), lastMessageAt: last, lastInboundAt: [...msgs].reverse().find((m) => !m.fromMe)?.at ?? null } },
          },
          include: { conversation: true },
        });
      }
      if (lead.conversation) {
        await prisma.message.createMany({
          data: msgs
            .filter((m) => m.id)
            .map((m) => ({
              businessId,
              conversationId: lead!.conversation!.id,
              direction: m.fromMe ? ("OUTBOUND" as const) : ("INBOUND" as const),
              senderType: m.fromMe ? ("USER" as const) : ("CUSTOMER" as const),
              text: m.text.slice(0, 4000),
              providerMessageId: m.id,
              sendState: "SENT" as const,
              createdAt: m.at,
            })),
          skipDuplicates: true,
        });
      }
      found++;
    } catch (err) {
      logger.warn({ businessId, err: String(err) }, "chat sync: storing a chat failed");
    }
  }
  if (found > 0) {
    await prisma.chatSync.update({ where: { businessId }, data: { chatsFound: { increment: found } } });
    publish(businessId, { type: "sync.updated" });
  }
}

/** WhatsApp has sent all it will: sort the new chats (if asked) and finish. */
export async function finishSync(businessId: string): Promise<void> {
  const sync = await prisma.chatSync.findUnique({ where: { businessId } });
  if (!sync || sync.status !== "SYNCING") return;
  if (sync.sortMode === "AUTOMATIC") {
    await prisma.chatSync.update({ where: { businessId }, data: { status: "SORTING" } });
    publish(businessId, { type: "sync.updated" });
    try {
      await sortSyncedChats(businessId, sync.startedAt ?? new Date(0));
    } catch (err) {
      logger.error({ businessId, err: String(err) }, "chat sync: sorting failed");
      await prisma.chatSync.update({ where: { businessId }, data: { status: "FAILED", finishedAt: new Date() } });
      publish(businessId, { type: "sync.updated" });
      return;
    }
  }
  await prisma.chatSync.update({ where: { businessId }, data: { status: "DONE", finishedAt: new Date() } });
  publish(businessId, { type: "sync.updated" });
}

/** Give every chat the sync created a status, or a suggestion for a person to confirm. */
export async function sortSyncedChats(businessId: string, since: Date): Promise<void> {
  for (;;) {
    const leads = await prisma.lead.findMany({
      where: { businessId, source: "Chat sync", createdAt: { gte: since }, statusSetAt: null, needsReview: false, suggestedStatus: null },
      take: SORT_CHUNK,
      orderBy: { id: "asc" },
      include: { conversation: { include: { messages: { orderBy: { createdAt: "desc" }, take: 10 } } } },
    });
    if (leads.length === 0) return;
    const now = new Date();
    for (const lead of leads) {
      const messages = (lead.conversation?.messages ?? []).reverse().map((m) => ({ fromMe: m.direction === "OUTBOUND", text: m.text }));
      const guess = sortChat(messages);
      if (guess.confidence >= CONFIDENCE_THRESHOLD) {
        await prisma.lead.update({
          where: { id: lead.id },
          data: {
            status: guess.status,
            statusSetAt: now,
            statusSetByAutomation: true,
            ...(guess.status === "OPTED_OUT" ? { optIn: "OPTED_OUT" as const } : {}),
          },
        });
      } else {
        await prisma.lead.update({ where: { id: lead.id }, data: { needsReview: true, suggestedStatus: guess.status, suggestedConfidence: guess.confidence } });
      }
    }
    await prisma.chatSync.update({ where: { businessId }, data: { chatsSorted: { increment: leads.length } } });
    publish(businessId, { type: "sync.updated" });
  }
}

const WAIT_FOR_SCAN_MS = 15 * 60_000;

/** Finish syncs that WhatsApp stopped sending to (no history for a while). Run from the worker's timer. */
export async function finishIdleSyncs(now = new Date(), idleMs = 2 * 60_000): Promise<void> {
  const idle = await prisma.chatSync.findMany({ where: { status: "SYNCING", updatedAt: { lt: new Date(now.getTime() - idleMs) } }, select: { businessId: true, startedAt: true } });
  for (const { businessId, startedAt } of idle) {
    const conn = await prisma.whatsAppConnection.findUnique({ where: { businessId }, select: { status: true } });
    if (conn?.status !== "CONNECTED") {
      // Still waiting for the new scan: don't finish an empty sync, but give up after a while.
      if (startedAt && now.getTime() - startedAt.getTime() > WAIT_FOR_SCAN_MS) {
        await prisma.chatSync.update({ where: { businessId }, data: { status: "FAILED", finishedAt: now } });
        publish(businessId, { type: "sync.updated" });
      }
      continue;
    }
    await finishSync(businessId).catch((err) => logger.error({ businessId, err: String(err) }, "finishing sync failed"));
  }
}
