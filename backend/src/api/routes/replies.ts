// Reply library (FR-03), business settings, and the reply tester (FR-18).
import { Router } from "express";
import { z } from "zod";
import { prisma } from "../../db/prisma.js";
import { buildMenuText, decide, normalize, type LibraryReply } from "../../matching/matcher.js";
import { isValidTimeZone } from "../../matching/hours.js";
import { publish } from "../../realtime/events.js";
import { requirePermission } from "../auth.js";
import { badRequest, conflict, ctx, forbidden, notFound, param, parse } from "../http.js";

export const repliesRouter = Router({ mergeParams: true });
export const settingsRouter = Router({ mergeParams: true });

const edit = requirePermission("replies:edit");
const view = requirePermission("replies:view");
const settingsEdit = requirePermission("settings:edit");
const settingsView = requirePermission("settings:view");

const keywordList = z
  .array(z.string().trim().min(1).max(60))
  .min(1, "Add at least one keyword")
  .max(50)
  .transform((list) => [...new Set(list.map(normalize).filter(Boolean))]);

const replyBody = z.object({
  title: z.string().trim().min(1).max(120),
  body: z.string().min(1).max(4000),
  menuLabel: z.string().trim().min(1).max(60),
  menuOrder: z.number().int().min(0).max(999).optional(),
  priority: z.number().int().min(-100).max(100).default(0),
  active: z.boolean().default(true),
  keywords: keywordList,
});

function serializeReply(r: { id: string; title: string; body: string; menuLabel: string; menuOrder: number; priority: number; active: boolean; updatedAt: Date; keywords: { phrase: string }[] }) {
  return { ...r, keywords: r.keywords.map((k) => k.phrase).sort() };
}

/** A keyword may belong to only one reply per business. */
async function assertKeywordsFree(businessId: string, keywords: string[], exceptReplyId?: string) {
  const taken = await prisma.keyword.findMany({
    where: { businessId, phrase: { in: keywords }, ...(exceptReplyId ? { NOT: { replyId: exceptReplyId } } : {}) },
    include: { reply: { select: { title: true } } },
  });
  if (taken.length) {
    throw conflict(taken.map((k) => `"${k.phrase}" is already used by "${k.reply.title}"`).join("; "));
  }
}

repliesRouter.get("/", view, async (req, res) => {
  const { businessId } = ctx(req);
  const replies = await prisma.reply.findMany({
    where: { businessId },
    include: { keywords: { select: { phrase: true } } },
    orderBy: [{ menuOrder: "asc" }, { title: "asc" }],
  });
  res.json({ items: replies.map(serializeReply) });
});

repliesRouter.post("/", edit, async (req, res) => {
  const { businessId, userId } = ctx(req);
  const body = parse(replyBody, req.body);
  await assertKeywordsFree(businessId, body.keywords);
  const maxOrder = await prisma.reply.aggregate({ where: { businessId }, _max: { menuOrder: true } });
  const reply = await prisma.reply.create({
    data: {
      businessId,
      title: body.title,
      body: body.body,
      menuLabel: body.menuLabel,
      menuOrder: body.menuOrder ?? (maxOrder._max.menuOrder ?? 0) + 1,
      priority: body.priority,
      active: body.active,
      keywords: { create: body.keywords.map((phrase) => ({ businessId, phrase })) },
    },
    include: { keywords: { select: { phrase: true } } },
  });
  await prisma.auditLog.create({ data: { businessId, actorId: userId, action: "reply.create", target: reply.id } });
  publish(businessId, { type: "replies.updated" });
  res.status(201).json(serializeReply(reply));
});

repliesRouter.patch("/:replyId", edit, async (req, res) => {
  const { businessId, userId } = ctx(req);
  const body = parse(replyBody.partial(), req.body);
  const existing = await prisma.reply.findFirst({ where: { id: param(req, "replyId"), businessId } });
  if (!existing) throw notFound("Reply not found");
  if (body.keywords) await assertKeywordsFree(businessId, body.keywords, existing.id);

  const { keywords, ...fields } = body;
  const reply = await prisma.$transaction(async (tx) => {
    if (keywords) {
      await tx.keyword.deleteMany({ where: { replyId: existing.id } });
      await tx.keyword.createMany({ data: keywords.map((phrase) => ({ businessId, replyId: existing.id, phrase })) });
    }
    return tx.reply.update({ where: { id: existing.id }, data: fields, include: { keywords: { select: { phrase: true } } } });
  });
  await prisma.auditLog.create({ data: { businessId, actorId: userId, action: "reply.update", target: reply.id } });
  publish(businessId, { type: "replies.updated" });
  res.json(serializeReply(reply));
});

/** Set the menu order in one go: { order: [replyId, ...] }. */
repliesRouter.put("/order", edit, async (req, res) => {
  const { businessId } = ctx(req);
  const { order } = parse(z.object({ order: z.array(z.string()).min(1) }), req.body);
  const owned = await prisma.reply.count({ where: { businessId, id: { in: order } } });
  if (owned !== new Set(order).size) throw badRequest("order: contains replies that don't belong to this business");
  await prisma.$transaction(order.map((id, i) => prisma.reply.update({ where: { id }, data: { menuOrder: i + 1 } })));
  publish(businessId, { type: "replies.updated" });
  res.status(204).end();
});

repliesRouter.delete("/:replyId", edit, async (req, res) => {
  const { businessId, userId } = ctx(req);
  const existing = await prisma.reply.findFirst({ where: { id: param(req, "replyId"), businessId } });
  if (!existing) throw notFound("Reply not found");
  await prisma.reply.delete({ where: { id: existing.id } });
  await prisma.auditLog.create({ data: { businessId, actorId: userId, action: "reply.delete", target: existing.title } });
  publish(businessId, { type: "replies.updated" });
  res.status(204).end();
});

/** Reply tester: what would be sent for this message? Sends nothing. */
repliesRouter.post("/test", view, async (req, res) => {
  const { businessId } = ctx(req);
  const { text } = parse(z.object({ text: z.string().min(1).max(2000) }), req.body);
  const [settings, replies] = await Promise.all([
    prisma.businessSettings.findUniqueOrThrow({ where: { businessId } }),
    prisma.reply.findMany({ where: { businessId, active: true }, include: { keywords: true } }),
  ]);
  const library: LibraryReply[] = replies.map((r) => ({
    id: r.id, title: r.title, menuLabel: r.menuLabel, menuOrder: r.menuOrder, priority: r.priority, keywords: r.keywords.map((k) => k.phrase),
  }));
  const decision = decide(text, library, settings, { menuSentRecently: false, recentlySentReplyIds: new Set() });
  const byId = new Map(replies.map((r) => [r.id, r]));

  const messages =
    decision.type === "replies"
      ? decision.matches.map((m) => ({ replyId: m.replyId, title: byId.get(m.replyId)?.title, matchedKeyword: m.keyword, text: byId.get(m.replyId)?.body }))
      : decision.type === "menu"
        ? [{ text: buildMenuText(settings.welcomeMenuIntro, library) }]
        : decision.type === "handoff"
          ? [{ text: settings.handoffMessage }]
          : [];
  res.json({ outcome: decision.type, reason: "reason" in decision ? decision.reason : null, messages });
});

// ---------------------------------------------------------------- settings

const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use HH:MM (24-hour)");

const settingsBody = z
  .object({
    autoReplyEnabled: z.boolean(),
    welcomeMenuIntro: z.string().trim().min(1).max(1000),
    handoffMessage: z.string().trim().min(1).max(1000),
    handoffKeywords: z.array(z.string().trim().min(1).max(60)).max(100),
    optOutKeywords: z.array(z.string().trim().min(1).max(60)).max(20),
    greetingKeywords: z.array(z.string().trim().min(1).max(60)).max(50),
    replyCooldownMinutes: z.number().int().min(0).max(7 * 24 * 60),
    groupingDelaySeconds: z.number().int().min(0).max(60),
    maxRepliesPerMessage: z.number().int().min(1).max(5),
    messageRetentionDays: z.number().int().min(7).max(3650),
    businessHoursEnabled: z.boolean(),
    timezone: z.string().refine(isValidTimeZone, "Unknown time zone"),
    businessHours: z
      .object(
        Object.fromEntries(
          ["mon", "tue", "wed", "thu", "fri", "sat", "sun"].map((d) => [
            d,
            z.object({ open: hhmm, close: hhmm }).refine((h) => h.open !== h.close, "open and close must differ").nullable(),
          ]),
        ),
      )
      .partial(),
    afterHoursMode: z.enum(["REPLIES_CONTINUE", "AWAY_ONLY"]),
    afterHoursMessage: z.string().trim().min(1).max(1000),
    followUpDailyCap: z.number().int().min(1).max(10_000),
    broadcastHourlyCap: z.number().int().min(1).max(10_000),
    broadcastDailyCap: z.number().int().min(1).max(100_000),
    stopLine: z.string().trim().min(5).max(200).refine((t) => /stop/i.test(t), "The line must contain the word STOP"),
    sourceRules: z.array(z.object({ phrase: z.string().trim().min(1).max(60), source: z.string().trim().min(1).max(60) })).max(50),
  })
  .partial();

settingsRouter.get("/", settingsView, async (req, res) => {
  res.json(await prisma.businessSettings.findUniqueOrThrow({ where: { businessId: ctx(req).businessId } }));
});

settingsRouter.patch("/", settingsEdit, async (req, res) => {
  const { businessId, userId } = ctx(req);
  const body = parse(settingsBody, req.body);
  const updated = await prisma.businessSettings.update({ where: { businessId }, data: body });
  publish(businessId, { type: "settings.updated" });
  await prisma.auditLog.create({ data: { businessId, actorId: userId, action: "settings.update", target: Object.keys(body).join(",") } });
  res.json(updated);
});

/**
 * The sending limits are the one setting the people who send can change: anyone who may
 * schedule follow-ups can change that cap, anyone who may broadcast can change those.
 */
settingsRouter.patch("/limits", async (req, res) => {
  const { businessId, userId, permissions } = ctx(req);
  const body = parse(
    z
      .object({
        followUpDailyCap: z.number().int().min(1).max(10_000),
        broadcastHourlyCap: z.number().int().min(1).max(10_000),
        broadcastDailyCap: z.number().int().min(1).max(100_000),
      })
      .partial(),
    req.body,
  );
  if (body.followUpDailyCap !== undefined && !permissions.includes("followup:schedule")) throw forbidden();
  if ((body.broadcastHourlyCap !== undefined || body.broadcastDailyCap !== undefined) && !permissions.includes("broadcast:send")) throw forbidden();
  const updated = await prisma.businessSettings.update({ where: { businessId }, data: body });
  publish(businessId, { type: "settings.updated" });
  await prisma.auditLog.create({ data: { businessId, actorId: userId, action: "settings.limits", target: JSON.stringify(body) } });
  res.json({
    followUpDailyCap: updated.followUpDailyCap,
    broadcastHourlyCap: updated.broadcastHourlyCap,
    broadcastDailyCap: updated.broadcastDailyCap,
  });
});
