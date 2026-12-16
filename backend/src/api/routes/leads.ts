// Lead details, status changes, assignment, follow-ups, CSV export, deletion.
import { Router } from "express";
import { z } from "zod";
import { prisma } from "../../db/prisma.js";
import { publish } from "../../realtime/events.js";
import { requirePermission } from "../auth.js";
import { perUser } from "../rateLimit.js";
import { badRequest, ctx, notFound, param, parse } from "../http.js";
import { serializeLead } from "../serializers.js";
import { cancelReasonForStatus, cancelScheduledForLead } from "../../scheduling/cancel.js";

export const leadsRouter = Router({ mergeParams: true });

const leadInclude = {
  assignee: { select: { id: true, name: true } },
  statusSetBy: { select: { id: true, name: true } },
} as const;

const STATUS = z.enum(["NEW", "ENGAGED", "FOLLOW_UP", "CONVERTED", "LOST", "OPTED_OUT"]);

const patchBody = z
  .object({
    name: z.string().trim().max(120).nullable(),
    source: z.string().trim().max(120).nullable(),
    notes: z.string().max(5000).nullable(),
    status: STATUS,
    assigneeId: z.string().nullable(),
    followUpDueAt: z.iso.datetime({ offset: true }).nullable(),
  })
  .partial();

/** Follow-up queue: leads marked Follow-up, soonest due first. */
leadsRouter.get("/follow-ups", requirePermission("followup:view"), async (req, res) => {
  const { businessId, userId } = ctx(req);
  const { assignee } = parse(z.object({ assignee: z.string().optional() }), req.query);
  const leads = await prisma.lead.findMany({
    where: {
      businessId,
      status: "FOLLOW_UP",
      ...(assignee === "me" ? { assigneeId: userId } : assignee ? { assigneeId: assignee } : {}),
    },
    include: { ...leadInclude, conversation: { select: { id: true } } },
    orderBy: [{ followUpDueAt: { sort: "asc", nulls: "last" } }],
  });
  res.json({ items: leads.map((l) => ({ ...serializeLead(l), conversationId: l.conversation?.id ?? null })) });
});

/** CSV export of selected leads (ids=a,b,c) or all leads matching ?status=. */
leadsRouter.get("/export.csv", requirePermission("lead:export"), perUser("export", 3_600_000, 20, "Export limit reached. Try again later."), async (req, res) => {
  const { businessId, userId } = ctx(req);
  const q = parse(z.object({ ids: z.string().optional(), status: STATUS.optional(), includeMessages: z.enum(["true", "false"]).optional() }), req.query);
  const ids = q.ids?.split(",").filter(Boolean);
  const leads = await prisma.lead.findMany({
    where: { businessId, ...(ids ? { id: { in: ids } } : {}), ...(q.status ? { status: q.status } : {}) },
    include: { assignee: { select: { name: true } }, conversation: { select: { id: true } } },
    orderBy: { firstContactAt: "asc" },
  });

  const rows: string[][] = [["Name", "WhatsApp name", "Phone", "Status", "Opt-in", "Assignee", "Follow-up due", "Courses asked about", "Source", "First contact", "Last message", "Notes"]];
  for (const l of leads) {
    rows.push([
      l.name ?? "", l.profileName ?? "", l.phone ?? "", l.status, l.optIn, l.assignee?.name ?? "",
      l.followUpDueAt?.toISOString() ?? "", l.interests.join("; "), l.source ?? "",
      l.firstContactAt.toISOString(), l.lastMessageAt?.toISOString() ?? "", l.notes ?? "",
    ]);
  }
  if (q.includeMessages === "true") {
    const messages = await prisma.message.findMany({
      where: { businessId, conversationId: { in: leads.map((l) => l.conversation?.id).filter((x): x is string => !!x) } },
      include: { conversation: { select: { lead: { select: { phone: true, name: true } } } } },
      orderBy: { createdAt: "asc" },
    });
    rows.push([], ["Lead", "Phone", "Time", "Direction", "Sender", "Text", "Send state"]);
    for (const m of messages) {
      const lead = m.conversation.lead;
      rows.push([lead.name ?? "", lead.phone ?? "", m.createdAt.toISOString(), m.direction, m.senderType, m.text, m.sendState]);
    }
  }

  await prisma.auditLog.create({ data: { businessId, actorId: userId, action: "leads.export", target: `${leads.length} leads` } });
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="leads-${new Date().toISOString().slice(0, 10)}.csv"`);
  res.send("﻿" + rows.map((r) => r.map(csvCell).join(",")).join("\r\n"));
});

/**
 * One chat as a single readable table (FR-14 "selected ... conversation records"):
 * the customer's messages, auto-replies and staff replies, oldest first, in the business's time zone.
 */
leadsRouter.get("/:leadId/export.csv", requirePermission("lead:export"), perUser("export", 3_600_000, 20, "Export limit reached. Try again later."), async (req, res) => {
  const { businessId, userId } = ctx(req);
  const lead = await load(businessId, param(req, "leadId"));
  const [settings, messages] = await Promise.all([
    prisma.businessSettings.findUnique({ where: { businessId }, select: { timezone: true } }),
    prisma.message.findMany({
      where: { businessId, conversation: { leadId: lead.id } },
      include: { sentBy: { select: { name: true } } },
      orderBy: { createdAt: "asc" },
    }),
  ]);
  const time = localTimeFormatter(settings?.timezone ?? "Africa/Lagos");
  const customer = lead.name ?? lead.profileName ?? lead.phone ?? "Customer";

  const rows: string[][] = [["Customer", "Phone", "Time", "From", "Sender", "Message", "Status"]];
  for (const m of messages) {
    const [from, sender] =
      m.senderType === "CUSTOMER" ? ["Customer", customer]
      : m.senderType === "AUTOMATION" ? ["Auto-reply", "Auto-reply"]
      : ["Team", m.sentBy?.name ?? "Sent from the WhatsApp phone"];
    rows.push([customer, lead.phone ?? "", time(m.createdAt), from, sender, m.text, SEND_STATE_LABEL[m.sendState]]);
  }

  await prisma.auditLog.create({ data: { businessId, actorId: userId, action: "lead.export_chat", target: lead.id } });
  const slug = customer.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "customer";
  const digits = (lead.phone ?? "").replace(/\D/g, "");
  const file = ["chat", slug, digits, new Date().toISOString().slice(0, 10)].filter(Boolean).join("-");
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="${file}.csv"`);
  res.send("﻿" + rows.map((r) => r.map(csvCell).join(",")).join("\r\n"));
});

leadsRouter.get("/:leadId", async (req, res) => {
  const lead = await load(ctx(req).businessId, param(req, "leadId"));
  res.json(serializeLead(lead));
});

leadsRouter.patch("/:leadId", requirePermission("lead:update"), async (req, res) => {
  const { businessId, userId } = ctx(req);
  const body = parse(patchBody, req.body);
  const lead = await load(businessId, param(req, "leadId"));

  if (body.assigneeId) {
    const member = await prisma.membership.findUnique({ where: { businessId_userId: { businessId, userId: body.assigneeId } } });
    if (!member) throw badRequest("assigneeId: that person is not a member of this business");
  }

  const nextStatus = body.status ?? lead.status;
  const nextAssignee = body.assigneeId !== undefined ? body.assigneeId : lead.assigneeId;
  const nextDue = body.followUpDueAt !== undefined ? body.followUpDueAt : lead.followUpDueAt;
  // PRD: a follow-up needs an owner and a due date.
  if (nextStatus === "FOLLOW_UP" && (!nextAssignee || !nextDue)) {
    throw badRequest("A follow-up needs an assigned person and a due date");
  }

  const statusChanged = body.status !== undefined && body.status !== lead.status;
  const updated = await prisma.lead.update({
    where: { id: lead.id },
    data: {
      ...(body.name !== undefined ? { name: body.name || null } : {}),
      ...(body.source !== undefined ? { source: body.source || null } : {}),
      ...(body.notes !== undefined ? { notes: body.notes } : {}),
      ...(body.assigneeId !== undefined ? { assigneeId: body.assigneeId } : {}),
      ...(body.followUpDueAt !== undefined ? { followUpDueAt: body.followUpDueAt ? new Date(body.followUpDueAt) : null } : {}),
      ...(statusChanged
        ? {
            status: body.status,
            ...(body.status === "OPTED_OUT" ? { optIn: "OPTED_OUT" as const } : {}),
            statusSetById: userId,
            statusSetAt: new Date(),
            statusSetByAutomation: false,
            // Leaving Follow-up clears the due date.
            ...(body.status !== "FOLLOW_UP" && body.followUpDueAt === undefined ? { followUpDueAt: null } : {}),
          }
        : {}),
    },
    include: leadInclude,
  });

  const endsFollowUps = statusChanged && body.status ? cancelReasonForStatus(body.status) : null;
  if (endsFollowUps) await cancelScheduledForLead(businessId, lead.id, endsFollowUps);
  if (statusChanged && body.status === "OPTED_OUT") await prisma.listMember.deleteMany({ where: { leadId: lead.id } });
  const conversation = await prisma.conversation.findUnique({ where: { leadId: lead.id }, select: { id: true } });
  if (conversation) {
    const events = [];
    if (statusChanged) events.push({ conversationId: conversation.id, type: "STATUS_CHANGED" as const, actorId: userId, detail: `${lead.status} -> ${body.status}` });
    if (body.assigneeId !== undefined && body.assigneeId !== lead.assigneeId) {
      events.push({ conversationId: conversation.id, type: "ASSIGNED" as const, actorId: userId, detail: updated.assignee?.name ?? "Unassigned" });
    }
    if (events.length) await prisma.conversationEvent.createMany({ data: events });
  }
  publish(businessId, { type: "lead.updated", leadId: lead.id, conversationId: conversation?.id });
  res.json(serializeLead(updated));
});

/** Owner-only: delete a lead and all its messages (PRD FR-15). */
leadsRouter.delete("/:leadId", requirePermission("lead:delete"), async (req, res) => {
  const { businessId, userId } = ctx(req);
  const lead = await load(businessId, param(req, "leadId"));
  await prisma.$transaction([
    prisma.lead.delete({ where: { id: lead.id } }), // cascades to conversation, messages, events, reply logs
    // Audit entry keeps no message content, only that a deletion happened.
    prisma.auditLog.create({ data: { businessId, actorId: userId, action: "lead.delete", target: lead.id } }),
  ]);
  publish(businessId, { type: "lead.deleted", leadId: lead.id });
  res.status(204).end();
});

async function load(businessId: string, leadId: string) {
  const lead = await prisma.lead.findFirst({ where: { id: leadId, businessId }, include: leadInclude });
  if (!lead) throw notFound("Lead not found");
  return lead;
}

const SEND_STATE_LABEL = { RECEIVED: "Received", PENDING: "Sending", SENT: "Sent", FAILED: "Not sent" } as const;

/** "2026-12-02 11:57" in the given IANA time zone. */
function localTimeFormatter(timeZone: string) {
  const fmt = new Intl.DateTimeFormat("en-CA", {
    timeZone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  });
  return (d: Date) => fmt.format(d).replace(", ", " ");
}

function csvCell(value: string): string {
  // Neutralize spreadsheet formulas and quote when needed.
  let v = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  if (/[",\r\n]/.test(v)) v = `"${v.replace(/"/g, '""')}"`;
  return v;
}
