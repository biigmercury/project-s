// Scheduled follow-ups: a message to send to one lead at a chosen time.
import { Router } from "express";
import { z } from "zod";
import { prisma } from "../../db/prisma.js";
import type { Prisma } from "../../generated/prisma/client.js";
import { leadBlockReason } from "../../scheduling/rules.js";
import { publish } from "../../realtime/events.js";
import { requirePermission } from "../auth.js";
import { badRequest, conflict, ctx, notFound, param, parse } from "../http.js";

export const scheduledRouter = Router({ mergeParams: true });

const MIN_AHEAD_MS = 5 * 60_000;
const MAX_AHEAD_MS = 60 * 86_400_000;
const text = z.string().trim().min(1, "Write the message").max(1000, "Keep it under 1000 characters");

const include = {
  lead: { select: { name: true, profileName: true, phone: true, conversation: { select: { id: true } } } },
  createdBy: { select: { id: true, name: true } },
} satisfies Prisma.ScheduledMessageInclude;
type Row = Prisma.ScheduledMessageGetPayload<{ include: typeof include }>;

const serialize = (s: Row) => ({
  id: s.id,
  leadId: s.leadId,
  conversationId: s.conversationId ?? s.lead.conversation?.id ?? null,
  leadName: s.lead.name ?? s.lead.profileName ?? s.lead.phone ?? null,
  text: s.text,
  sendAt: s.sendAt,
  state: s.state,
  cancelReason: s.cancelReason,
  createdBy: s.createdBy,
  createdAt: s.createdAt,
});

function checkSendAt(value: Date) {
  const ahead = value.getTime() - Date.now();
  if (ahead < MIN_AHEAD_MS) throw badRequest("sendAt: Choose a time at least 5 minutes from now");
  if (ahead > MAX_AHEAD_MS) throw badRequest("sendAt: Choose a time within the next 60 days");
}

scheduledRouter.get("/", requirePermission("followup:view"), async (req, res) => {
  const { businessId } = ctx(req);
  const q = parse(z.object({ leadId: z.string().optional(), state: z.enum(["SCHEDULED", "SENT", "CANCELLED", "FAILED"]).optional(), limit: z.coerce.number().int().min(1).max(200).default(100) }), req.query);
  const rows = await prisma.scheduledMessage.findMany({
    where: { businessId, ...(q.leadId ? { leadId: q.leadId } : {}), ...(q.state ? { state: q.state } : {}) },
    orderBy: q.state === "SCHEDULED" ? { sendAt: "asc" } : { sendAt: "desc" },
    take: q.limit,
    include,
  });
  res.json({ items: rows.map(serialize) });
});

scheduledRouter.post("/", requirePermission("followup:schedule"), async (req, res) => {
  const { businessId, userId } = ctx(req);
  const body = parse(z.object({ leadId: z.string().min(1), text, sendAt: z.coerce.date() }), req.body);
  checkSendAt(body.sendAt);
  const lead = await prisma.lead.findFirst({ where: { id: body.leadId, businessId }, include: { conversation: { select: { id: true } } } });
  if (!lead) throw notFound("Lead not found");
  const blocked = leadBlockReason(lead);
  if (blocked) throw conflict(blocked);
  const created = await prisma.scheduledMessage.create({
    data: { businessId, leadId: lead.id, conversationId: lead.conversation?.id ?? null, text: body.text, sendAt: body.sendAt, createdById: userId },
    include,
  });
  publish(businessId, { type: "scheduled.updated" });
  res.status(201).json(serialize(created));
});

async function findScheduled(req: Parameters<typeof ctx>[0]) {
  const s = await prisma.scheduledMessage.findFirst({ where: { id: param(req, "id"), businessId: ctx(req).businessId }, include });
  if (!s) throw notFound("Scheduled message not found");
  return s;
}

scheduledRouter.patch("/:id", requirePermission("followup:schedule"), async (req, res) => {
  const { businessId } = ctx(req);
  const s = await findScheduled(req);
  if (s.state !== "SCHEDULED") throw conflict("Only a scheduled message can be changed");
  const body = parse(z.object({ text: text.optional(), sendAt: z.coerce.date().optional() }), req.body);
  if (body.sendAt) checkSendAt(body.sendAt);
  const updated = await prisma.scheduledMessage.update({ where: { id: s.id }, data: { ...(body.text ? { text: body.text } : {}), ...(body.sendAt ? { sendAt: body.sendAt } : {}) }, include });
  publish(businessId, { type: "scheduled.updated" });
  res.json(serialize(updated));
});

scheduledRouter.post("/:id/cancel", requirePermission("followup:schedule"), async (req, res) => {
  const { businessId } = ctx(req);
  const s = await findScheduled(req);
  if (s.state !== "SCHEDULED") throw conflict("Only a scheduled message can be cancelled");
  const updated = await prisma.scheduledMessage.update({ where: { id: s.id }, data: { state: "CANCELLED", cancelReason: "BY_USER" }, include });
  publish(businessId, { type: "scheduled.updated" });
  res.json(serialize(updated));
});
