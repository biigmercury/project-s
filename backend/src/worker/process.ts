// Decide and act on a conversation's newest inbound messages.
// Messages arriving within the grouping delay are combined and matched once.
import { prisma } from "../db/prisma.js";
import { logger } from "../lib/logger.js";
import { isOpen, type WeeklyHours } from "../matching/hours.js";
import { buildMenuText, decide, normalize, type LibraryReply } from "../matching/matcher.js";
import type { MessagingConnection } from "../messaging/types.js";
import type { ProcessJob } from "../queue/index.js";
import { notifyNeedsPerson } from "../notifications/index.js";
import { publish } from "../realtime/events.js";
import { cancelScheduledForLead } from "../scheduling/cancel.js";
import { deliverStoredMessage } from "./send.js";

type GetConnection = (businessId: string) => MessagingConnection | undefined;

export async function processConversation(job: ProcessJob, getConnection: GetConnection, now = new Date()): Promise<void> {
  const { businessId, conversationId, messageId } = job;
  const log = logger.child({ businessId, conversationId });

  const conversation = await prisma.conversation.findFirst({
    where: { id: conversationId, businessId },
    include: { lead: true },
  });
  if (!conversation) return;

  // Only the job for the newest inbound message runs; earlier ones are folded into it.
  const latest = await prisma.message.findFirst({
    where: { conversationId, direction: "INBOUND" },
    orderBy: { createdAt: "desc" },
    select: { id: true, createdAt: true },
  });
  if (!latest || latest.id !== messageId) return;

  const pending = await prisma.message.findMany({
    where: {
      conversationId,
      direction: "INBOUND",
      ...(conversation.processedUpTo ? { createdAt: { gt: conversation.processedUpTo } } : {}),
    },
    orderBy: { createdAt: "asc" },
  });
  await prisma.conversation.update({ where: { id: conversationId }, data: { processedUpTo: latest.createdAt } });
  if (pending.length === 0) return;

  const settings = await prisma.businessSettings.findUnique({ where: { businessId } });
  // STOP is honoured whatever the chat's state: auto-reply off, a person handling it, any hour.
  if (settings && conversation.lead.status !== "OPTED_OUT") {
    const stop = pending.find((m) => m.messageType === "text" && settings.optOutKeywords.some((k) => normalize(k) === normalize(m.text)));
    if (stop) {
      await recordOptOut(businessId, conversation.leadId, conversationId, stop.text.trim(), now);
      return;
    }
  }
  if (!settings?.autoReplyEnabled) return;
  if (conversation.mode !== "AUTO") return; // a person is handling it, or it is waiting for one
  if (conversation.lead.status === "OPTED_OUT") return;

  const cooldownStart = new Date(now.getTime() - settings.replyCooldownMinutes * 60_000);
  const open = !settings.businessHoursEnabled || isOpen(now, settings.timezone, settings.businessHours as WeeklyHours);

  const conn = getConnection(businessId);
  const sendAutomated = async (text: string, replyId: string | null) => {
    const message = await prisma.message.create({
      data: { businessId, conversationId, direction: "OUTBOUND", senderType: "AUTOMATION", text, sendState: "PENDING", replyId, costCategory: "AUTO_REPLY" },
    });
    publish(businessId, { type: "message.created", conversationId, messageId: message.id });
    const sent = await deliverStoredMessage(conn, businessId, message.id, { typing: true });
    await prisma.conversation.update({ where: { id: conversationId }, data: { lastMessageAt: new Date() } });
    return sent;
  };
  const logReply = (data: { kind: "REPLY" | "MENU" | "HANDOFF" | "AFTER_HOURS"; replyId?: string | null; matchedKeyword?: string | null; suppressed?: boolean; unmatched?: boolean }) =>
    prisma.replyLog.create({ data: { businessId, conversationId, messageId: latest.id, ...data } });

  // Media and other unsupported messages go to a person (MVP is text-only).
  const unsupported = pending.find((m) => m.messageType !== "text");
  if (unsupported) {
    if (!open) {
      await sendAutomated(settings.afterHoursMessage, null);
      await logReply({ kind: "AFTER_HOURS" });
    }
    await requestHandoff(businessId, conversationId, `Sent a ${unsupported.text.replace(/[[\]]/g, "")}`);
    log.info({ outcome: "handoff", reason: "unsupported_message" }, "processed");
    return;
  }

  const [replies, recentLogs] = await Promise.all([
    prisma.reply.findMany({ where: { businessId, active: true }, include: { keywords: true } }),
    prisma.replyLog.findMany({
      where: { conversationId, kind: "REPLY", suppressed: false, createdAt: { gte: cooldownStart } },
      select: { replyId: true },
    }),
  ]);
  const library: LibraryReply[] = replies.map((r) => ({
    id: r.id,
    title: r.title,
    menuLabel: r.menuLabel,
    menuOrder: r.menuOrder,
    priority: r.priority,
    keywords: r.keywords.map((k) => k.phrase),
  }));

  const decision = decide(pending.map((m) => m.text).join("\n"), library, settings, {
    menuSentRecently: !!conversation.menuSentAt && conversation.menuSentAt >= cooldownStart,
    recentlySentReplyIds: new Set(recentLogs.map((l) => l.replyId).filter((id): id is string => !!id)),
  });
  log.info({ outcome: decision.type, open }, "processed");

  // Opting out is honoured at any hour.
  if (decision.type === "opt_out") {
    await recordOptOut(businessId, conversation.leadId, conversationId, decision.keyword, now);
    return;
  }

  // Closed, and the business only wants an away message: send it once per cooldown.
  if (!open && settings.afterHoursMode === "AWAY_ONLY") {
    const recentAway = await prisma.replyLog.findFirst({
      where: { conversationId, kind: "AFTER_HOURS", suppressed: false, createdAt: { gte: cooldownStart } },
    });
    if (!recentAway) {
      const sent = await sendAutomated(settings.afterHoursMessage, null);
      await logReply({ kind: "AFTER_HOURS", suppressed: !sent });
    }
    if (decision.type === "handoff") await requestHandoff(businessId, conversationId, decision.reason);
    return;
  }

  switch (decision.type) {
    case "handoff": {
      const unmatched = !decision.keyword; // not understood after the menu
      await sendAutomated(open ? settings.handoffMessage : settings.afterHoursMessage, null);
      await logReply({ kind: "HANDOFF", matchedKeyword: decision.keyword ?? null, unmatched });
      await requestHandoff(businessId, conversationId, decision.reason);
      return;
    }

    case "menu": {
      const sent = await sendAutomated(buildMenuText(settings.welcomeMenuIntro, library), null);
      await logReply({ kind: "MENU", suppressed: !sent, unmatched: !decision.greeting });
      if (sent) await prisma.conversation.update({ where: { id: conversationId }, data: { menuSentAt: now } });
      await markEngaged(businessId, conversation.leadId, conversation.lead.status, now);
      return;
    }

    case "replies": {
      const byId = new Map(replies.map((r) => [r.id, r]));
      const interests = new Set(conversation.lead.interests);
      for (const match of decision.matches) {
        const reply = byId.get(match.replyId);
        if (!reply) continue;
        const sent = await sendAutomated(reply.body, reply.id);
        // A failed send is logged as suppressed so it doesn't start the cooldown.
        await logReply({ kind: "REPLY", replyId: reply.id, matchedKeyword: match.keyword, suppressed: !sent });
        interests.add(reply.title);
      }
      await logSuppressed(businessId, conversationId, latest.id, decision.suppressed);
      await prisma.lead.update({ where: { id: conversation.leadId }, data: { interests: [...interests] } });
      await markEngaged(businessId, conversation.leadId, conversation.lead.status, now);
      publish(businessId, { type: "lead.updated", leadId: conversation.leadId, conversationId });
      return;
    }

    case "none":
      await logSuppressed(businessId, conversationId, latest.id, decision.suppressed);
      return;
  }
}

/** The customer asked to stop: no automated message of any kind goes to them again. */
async function recordOptOut(businessId: string, leadId: string, conversationId: string, keyword: string, now: Date) {
  await prisma.lead.update({
    where: { id: leadId },
    data: { status: "OPTED_OUT", optIn: "OPTED_OUT", statusSetAt: now, statusSetById: null, statusSetByAutomation: true, followUpDueAt: null },
  });
  await prisma.listMember.deleteMany({ where: { leadId } });
  await cancelScheduledForLead(businessId, leadId, "OPTED_OUT");
  await prisma.conversationEvent.create({ data: { conversationId, type: "OPTED_OUT", detail: `Customer sent "${keyword}"` } });
  publish(businessId, { type: "lead.updated", leadId, conversationId });
}

async function requestHandoff(businessId: string, conversationId: string, reason: string) {
  await prisma.conversation.update({
    where: { id: conversationId },
    data: { mode: "NEEDS_PERSON", handoffReason: reason, modeChangedAt: new Date(), takenOverById: null },
  });
  await prisma.conversationEvent.create({ data: { conversationId, type: "HANDOFF_REQUESTED", detail: reason } });
  publish(businessId, { type: "conversation.updated", conversationId });
  await notifyNeedsPerson(businessId, conversationId).catch((err) => logger.error({ err: String(err) }, "notify failed"));
}

async function logSuppressed(businessId: string, conversationId: string, messageId: string, replyIds: string[]) {
  if (replyIds.length === 0) return;
  await prisma.replyLog.createMany({
    data: replyIds.map((replyId) => ({ businessId, conversationId, messageId, kind: "REPLY" as const, replyId, suppressed: true })),
  });
}

/** New leads become Engaged once the business has replied. */
async function markEngaged(businessId: string, leadId: string, status: string, now: Date) {
  if (status !== "NEW") return;
  await prisma.lead.update({
    where: { id: leadId },
    data: { status: "ENGAGED", statusSetAt: now, statusSetById: null, statusSetByAutomation: true },
  });
  publish(businessId, { type: "lead.updated", leadId });
}
