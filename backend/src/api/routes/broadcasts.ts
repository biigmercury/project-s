// Broadcasts: one message to many opted-in contacts, sent slowly.
import { Router } from "express";
import { z } from "zod";
import type { Prisma } from "../../generated/prisma/client.js";
import { priceOf, spentInMonth } from "../../billing/index.js";
import { prisma } from "../../db/prisma.js";
import { BROADCAST_PER_MINUTE, eligibleWhere, queueRecipients } from "../../scheduling/broadcasts.js";
import { publish } from "../../realtime/events.js";
import { requirePermission } from "../auth.js";
import { badRequest, conflict, ctx, HttpError, notFound, param, parse } from "../http.js";

export const broadcastsRouter = Router({ mergeParams: true });
broadcastsRouter.use(requirePermission("broadcast:send"));

const include = { createdBy: { select: { id: true, name: true } }, list: { select: { name: true } } } satisfies Prisma.BroadcastInclude;
type Row = Prisma.BroadcastGetPayload<{ include: typeof include }>;

async function serialize(b: Row) {
  const [groups, currency] = await Promise.all([
    prisma.broadcastRecipient.groupBy({ by: ["state"], where: { broadcastId: b.id }, _count: { _all: true } }),
    prisma.businessSettings.findUniqueOrThrow({ where: { businessId: b.businessId }, select: { currency: true } }),
  ]);
  const flags = await prisma.broadcastRecipient.groupBy({ by: ["delivered", "read", "replied"], where: { broadcastId: b.id, state: "SENT" }, _count: { _all: true } });
  const n = (s: string) => groups.find((g) => g.state === s)?._count._all ?? 0;
  const sumWhere = (f: (g: (typeof flags)[number]) => boolean) => flags.filter(f).reduce((a, g) => a + g._count._all, 0);
  const sent = n("SENT");
  return {
    id: b.id,
    name: b.name,
    text: b.text,
    templateName: b.templateName,
    listId: b.listId,
    listName: b.list?.name ?? b.listName,
    state: b.state,
    scheduledAt: b.scheduledAt,
    startedAt: b.startedAt,
    finishedAt: b.finishedAt,
    counts: {
      total: n("PENDING") + n("SENT") + n("FAILED"),
      sent,
      delivered: sumWhere((g) => g.delivered),
      read: sumWhere((g) => g.read),
      replied: sumWhere((g) => g.replied),
      failed: n("FAILED"),
    },
    // Finished broadcasts store their cost; running ones show it so far.
    costMinor: b.state === "DONE" || b.state === "FAILED" ? b.costMinor : sent * priceOf("BROADCAST"),
    currency: currency.currency,
    createdBy: b.createdBy,
    createdAt: b.createdAt,
  };
}

const find = async (req: Parameters<typeof ctx>[0]) => {
  const b = await prisma.broadcast.findFirst({ where: { id: param(req, "id"), businessId: ctx(req).businessId }, include });
  if (!b) throw notFound("Broadcast not found");
  return b;
};

const listIdSchema = z.string().min(1).nullable();

async function assertList(businessId: string, listId: string | null) {
  if (listId && !(await prisma.contactList.findFirst({ where: { id: listId, businessId } }))) throw badRequest("listId: That list does not exist");
}

broadcastsRouter.get("/", async (req, res) => {
  const rows = await prisma.broadcast.findMany({
    where: { businessId: ctx(req).businessId },
    orderBy: { createdAt: "desc" },
    take: 100,
    include,
  });
  res.json({ items: await Promise.all(rows.map(serialize)) });
});

broadcastsRouter.get("/:id", async (req, res) => {
  res.json(await serialize(await find(req)));
});

async function estimate(businessId: string, listId: string | null) {
  const settings = await prisma.businessSettings.findUniqueOrThrow({ where: { businessId } });
  const base = { businessId, ...(listId ? { listMembers: { some: { listId } } } : {}) };
  const [recipients, skippedOptedOut, skippedNoOptIn, spent] = await Promise.all([
    prisma.lead.count({ where: eligibleWhere(businessId, listId) }),
    prisma.lead.count({ where: { ...base, OR: [{ optIn: "OPTED_OUT" }, { status: "OPTED_OUT" }] } }),
    prisma.lead.count({ where: { ...base, optIn: "UNKNOWN", status: { not: "OPTED_OUT" } } }),
    spentInMonth(businessId),
  ]);
  const costMinor = recipients * priceOf("BROADCAST");
  return {
    recipients,
    skippedOptedOut,
    skippedNoOptIn,
    costMinor,
    currency: settings.currency,
    durationMinutes: Math.ceil(recipients / BROADCAST_PER_MINUTE),
    remainingAfterMinor: settings.spendLimitMinor === null ? null : settings.spendLimitMinor - spent - costMinor,
    settings,
    spent,
  };
}

broadcastsRouter.post("/estimate", async (req, res) => {
  const { listId } = parse(z.object({ listId: listIdSchema.default(null) }), req.body);
  const { businessId } = ctx(req);
  await assertList(businessId, listId);
  const { settings: _s, spent: _p, ...result } = await estimate(businessId, listId);
  res.json(result);
});

broadcastsRouter.post("/", async (req, res) => {
  const { businessId, userId } = ctx(req);
  const body = parse(
    z.object({
      name: z.string().trim().min(1, "Give it a name").max(80),
      text: z.string().trim().min(1, "Write the message").max(1000, "Keep it under 1000 characters"),
      templateName: z.string().trim().max(100).nullish(),
      listId: listIdSchema.default(null),
      scheduledAt: z.coerce.date().nullish(),
    }),
    req.body,
  );
  if (!/\bstop\b/i.test(body.text)) throw badRequest('text: Add an opt-out line, such as "Reply STOP to stop receiving these messages."');
  if (body.scheduledAt && body.scheduledAt.getTime() < Date.now() + 60_000) throw badRequest("scheduledAt: Choose a time in the future");
  await assertList(businessId, body.listId);

  const est = await estimate(businessId, body.listId);
  if (est.recipients === 0) throw conflict("Nobody in this list has opted in to messages, so there's no one to send to");
  if (est.settings.spendLimitMinor && est.settings.spendLimitAction === "BLOCK" && est.spent + est.costMinor > est.settings.spendLimitMinor) {
    throw new HttpError(409, "This would take you over your monthly spending limit", "spend_limit");
  }

  const list = body.listId ? await prisma.contactList.findUniqueOrThrow({ where: { id: body.listId } }) : null;
  const now = new Date();
  const created = await prisma.broadcast.create({
    data: {
      businessId,
      name: body.name,
      text: body.text,
      templateName: body.templateName ?? null,
      listId: body.listId,
      listName: list?.name ?? null,
      state: body.scheduledAt ? "DRAFT" : "SENDING",
      scheduledAt: body.scheduledAt ?? null,
      startedAt: body.scheduledAt ? null : now,
      createdById: userId,
    },
    include,
  });
  await queueRecipients(businessId, created.id, body.listId);
  await prisma.auditLog.create({ data: { businessId, actorId: userId, action: "broadcast.create", target: created.id } });
  publish(businessId, { type: "broadcast.updated" });
  res.status(201).json(await serialize(created));
});

broadcastsRouter.post("/:id/pause", async (req, res) => {
  const b = await find(req);
  if (b.state !== "SENDING" && b.state !== "DRAFT") throw conflict("Only a broadcast that is sending or scheduled can be paused");
  const updated = await prisma.broadcast.update({ where: { id: b.id }, data: { state: "PAUSED" }, include });
  publish(b.businessId, { type: "broadcast.updated" });
  res.json(await serialize(updated));
});

broadcastsRouter.post("/:id/resume", async (req, res) => {
  const b = await find(req);
  if (b.state !== "PAUSED") throw conflict("Only a paused broadcast can be resumed");
  const later = b.scheduledAt && b.scheduledAt > new Date() && !b.startedAt;
  const updated = await prisma.broadcast.update({
    where: { id: b.id },
    data: later ? { state: "DRAFT" } : { state: "SENDING", startedAt: b.startedAt ?? new Date() },
    include,
  });
  publish(b.businessId, { type: "broadcast.updated" });
  res.json(await serialize(updated));
});
