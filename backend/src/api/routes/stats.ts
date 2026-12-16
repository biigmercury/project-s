// Basic summaries (FR-17): lead counts, reply activity, top replies, unmatched messages.
import { Router } from "express";
import { z } from "zod";
import { prisma } from "../../db/prisma.js";
import { requirePermission } from "../auth.js";
import { ctx, parse } from "../http.js";

export const statsRouter = Router({ mergeParams: true });

function periodStart(period: "today" | "7d" | "30d"): Date {
  const d = new Date();
  if (period === "today") d.setHours(0, 0, 0, 0);
  else d.setDate(d.getDate() - (period === "7d" ? 7 : 30));
  return d;
}

statsRouter.get("/", requirePermission("insights:view"), async (req, res) => {
  const { businessId } = ctx(req);
  const { period } = parse(z.object({ period: z.enum(["today", "7d", "30d"]).default("7d") }), req.query);
  const since = periodStart(period);
  const inPeriod = { gte: since };

  const [byStatus, needsPerson, connection, inbound, automated, manual, failed, newLeads, logs, top] = await Promise.all([
    prisma.lead.groupBy({ by: ["status"], where: { businessId }, _count: { _all: true } }),
    prisma.conversation.count({ where: { businessId, mode: "NEEDS_PERSON" } }),
    prisma.whatsAppConnection.findUnique({ where: { businessId }, select: { status: true, phone: true, lastError: true } }),
    prisma.message.count({ where: { businessId, direction: "INBOUND", createdAt: inPeriod } }),
    prisma.message.count({ where: { businessId, senderType: "AUTOMATION", sendState: "SENT", createdAt: inPeriod } }),
    prisma.message.count({ where: { businessId, senderType: "USER", sendState: "SENT", createdAt: inPeriod } }),
    prisma.message.count({ where: { businessId, direction: "OUTBOUND", sendState: "FAILED", createdAt: inPeriod } }),
    prisma.lead.count({ where: { businessId, firstContactAt: inPeriod } }),
    prisma.replyLog.groupBy({ by: ["kind"], where: { businessId, suppressed: false, createdAt: inPeriod }, _count: { _all: true } }),
    prisma.replyLog.groupBy({
      by: ["replyId"],
      where: { businessId, kind: "REPLY", suppressed: false, replyId: { not: null }, createdAt: inPeriod },
      _count: { _all: true },
      orderBy: { _count: { replyId: "desc" } },
      take: 10,
    }),
  ]);

  const titles = await prisma.reply.findMany({
    where: { id: { in: top.map((t) => t.replyId!).filter(Boolean) } },
    select: { id: true, title: true },
  });
  const titleOf = new Map(titles.map((t) => [t.id, t.title]));
  const kindCount = (k: string) => logs.find((l) => l.kind === k)?._count._all ?? 0;

  res.json({
    period,
    since,
    leads: {
      byStatus: Object.fromEntries(byStatus.map((r) => [r.status, r._count._all])),
      newInPeriod: newLeads,
    },
    needsPerson,
    connection: connection ?? { status: "DISCONNECTED", phone: null, lastError: null },
    messages: { inbound, automatedSent: automated, staffSent: manual, failed },
    automation: {
      repliesSent: kindCount("REPLY"),
      menusSent: kindCount("MENU"),
      handoffs: kindCount("HANDOFF"),
      afterHours: kindCount("AFTER_HOURS"),
    },
    topReplies: top.map((t) => ({ replyId: t.replyId, title: titleOf.get(t.replyId!) ?? "(deleted reply)", count: t._count._all })),
  });
});

/** Recent customer messages that matched no keyword, so the owner can add missing keywords. */
statsRouter.get("/unmatched", requirePermission("insights:view"), async (req, res) => {
  const { businessId } = ctx(req);
  const { limit } = parse(z.object({ limit: z.coerce.number().int().min(1).max(200).default(50) }), req.query);
  const logs = await prisma.replyLog.findMany({
    where: { businessId, unmatched: true, message: { isNot: null } },
    orderBy: { createdAt: "desc" },
    take: limit,
    include: {
      message: { select: { text: true, createdAt: true } },
      conversation: { select: { id: true, lead: { select: { name: true, profileName: true, phone: true } } } },
    },
  });
  res.json({
    items: logs.map((l) => ({
      id: l.id,
      outcome: l.kind, // MENU (first time) or HANDOFF (not understood after the menu)
      text: l.message!.text,
      receivedAt: l.message!.createdAt,
      conversationId: l.conversation.id,
      leadName: l.conversation.lead.name ?? l.conversation.lead.profileName ?? l.conversation.lead.phone,
    })),
  });
});
