// Dashboard list, summary, conversation timeline, takeover/resume, manual replies.
import { Router } from "express";
import { z } from "zod";
import { prisma } from "../../db/prisma.js";
import type { Prisma } from "../../generated/prisma/client.js";
import { outboundQueue } from "../../queue/index.js";
import { publish } from "../../realtime/events.js";
import { perUser } from "../rateLimit.js";
import { conflict, ctx, notFound, param, parse } from "../http.js";
import { displayState, serializeLead, type ConversationWithLead } from "../serializers.js";

export const conversationsRouter = Router({ mergeParams: true });

const STATUSES = ["NEW", "ENGAGED", "FOLLOW_UP", "CONVERTED", "LOST", "OPTED_OUT"] as const;

const listQuery = z.object({
  search: z.string().trim().optional(),
  /** "me" | "unassigned" | a user id; omitted = anyone */
  assignee: z.string().optional(),
  /** today | 7d | 30d; omitted = any time */
  since: z.enum(["today", "7d", "30d"]).optional(),
  status: z.enum(STATUSES).optional(),
  state: z.enum(["NEEDS_PERSON", "PERSON_HANDLING", "AUTO_REPLYING", "CLOSED"]).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  cursor: z.string().optional(),
});

const conversationInclude = {
  lead: { include: { assignee: { select: { id: true, name: true } }, statusSetBy: { select: { id: true, name: true } } } },
  takenOverBy: { select: { id: true, name: true } },
} satisfies Prisma.ConversationInclude;

function sinceDate(since?: string): Date | undefined {
  if (!since) return undefined;
  const d = new Date();
  if (since === "today") d.setHours(0, 0, 0, 0);
  else d.setDate(d.getDate() - (since === "7d" ? 7 : 30));
  return d;
}

conversationsRouter.get("/", async (req, res) => {
  const { businessId, userId } = ctx(req);
  const q = parse(listQuery, req.query);

  const leadWhere: Prisma.LeadWhereInput = {};
  if (q.status) leadWhere.status = q.status;
  if (q.assignee === "me") leadWhere.assigneeId = userId;
  else if (q.assignee === "unassigned") leadWhere.assigneeId = null;
  else if (q.assignee) leadWhere.assigneeId = q.assignee;
  if (q.search) {
    const digits = q.search.replace(/\D/g, "");
    leadWhere.OR = [
      { name: { contains: q.search, mode: "insensitive" } },
      { profileName: { contains: q.search, mode: "insensitive" } },
      ...(digits.length >= 3 ? [{ phone: { contains: digits } }] : []),
    ];
  }

  const where: Prisma.ConversationWhereInput = { businessId, lead: leadWhere };
  const from = sinceDate(q.since);
  if (from) where.lastMessageAt = { gte: from };
  if (q.state === "NEEDS_PERSON") where.mode = "NEEDS_PERSON";
  if (q.state === "PERSON_HANDLING") where.mode = "HUMAN";
  if (q.state === "AUTO_REPLYING") Object.assign(where, { mode: "AUTO", closedAt: null });
  if (q.state === "CLOSED") where.closedAt = { not: null };

  const rows = await prisma.conversation.findMany({
    where,
    include: {
      ...conversationInclude,
      messages: { orderBy: { createdAt: "desc" }, take: 1, include: { sentBy: { select: { name: true } } } },
    },
    // Conversations waiting for a person first, then most recent activity.
    orderBy: [{ mode: "desc" }, { lastMessageAt: { sort: "desc", nulls: "last" } }, { id: "asc" }],
    take: q.limit + 1,
    ...(q.cursor ? { cursor: { id: q.cursor }, skip: 1 } : {}),
  });

  const page = rows.slice(0, q.limit);
  // Latest outbound message per conversation, to flag "Last reply not sent".
  const lastOutbound = await prisma.message.findMany({
    where: { conversationId: { in: page.map((c) => c.id) }, direction: "OUTBOUND" },
    distinct: ["conversationId"],
    orderBy: { createdAt: "desc" },
    select: { conversationId: true, sendState: true },
  });
  const lastOutboundState = new Map(lastOutbound.map((m) => [m.conversationId, m.sendState]));

  res.json({
    items: page.map((c) => {
      const last = c.messages[0];
      return {
        ...serializeConversation(c),
        lastMessage: last
          ? { text: last.text, senderType: last.senderType, senderName: last.sentBy?.name ?? null, sendState: last.sendState, createdAt: last.createdAt }
          : null,
        lastReplyFailed: lastOutboundState.get(c.id) === "FAILED",
      };
    }),
    nextCursor: rows.length > q.limit ? page[page.length - 1].id : null,
  });
});

conversationsRouter.get("/summary", async (req, res) => {
  const { businessId } = ctx(req);
  const [needsPerson, personHandling, byStatus] = await Promise.all([
    prisma.conversation.count({ where: { businessId, mode: "NEEDS_PERSON" } }),
    prisma.conversation.count({ where: { businessId, mode: "HUMAN" } }),
    prisma.lead.groupBy({ by: ["status"], where: { businessId }, _count: { _all: true } }),
  ]);
  const statusCounts = Object.fromEntries(STATUSES.map((s) => [s, 0])) as Record<(typeof STATUSES)[number], number>;
  for (const row of byStatus) statusCounts[row.status] = row._count._all;
  res.json({ needsPerson, personHandling, statusCounts, total: Object.values(statusCounts).reduce((a, b) => a + b, 0) });
});

conversationsRouter.get("/:conversationId", async (req, res) => {
  const conversation = await load(req);
  const [messages, events] = await Promise.all([
    prisma.message.findMany({
      where: { conversationId: conversation.id },
      orderBy: { createdAt: "asc" },
      include: { sentBy: { select: { id: true, name: true } } },
    }),
    prisma.conversationEvent.findMany({
      where: { conversationId: conversation.id },
      orderBy: { createdAt: "asc" },
      include: { actor: { select: { id: true, name: true } } },
    }),
  ]);

  const timeline = [
    ...messages.map((m) => ({
      kind: "message" as const,
      id: m.id,
      createdAt: m.createdAt,
      direction: m.direction,
      senderType: m.senderType,
      sender: m.sentBy,
      text: m.text,
      messageType: m.messageType,
      sendState: m.sendState,
      error: m.error,
    })),
    ...events.map((e) => ({
      kind: "event" as const,
      id: e.id,
      createdAt: e.createdAt,
      type: e.type,
      actor: e.actor, // null = automation
      detail: e.detail,
    })),
  ].sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());

  res.json({ ...serializeConversation(conversation), timeline });
});

conversationsRouter.post("/:conversationId/take-over", async (req, res) => {
  const { userId } = ctx(req);
  const c = await load(req);
  if (c.mode === "HUMAN" && c.takenOverById === userId) return void res.json(serializeConversation(c));
  const updated = await prisma.conversation.update({
    where: { id: c.id },
    data: { mode: "HUMAN", takenOverById: userId, modeChangedAt: new Date() },
    include: conversationInclude,
  });
  await prisma.conversationEvent.create({ data: { conversationId: c.id, type: "TAKEN_OVER", actorId: userId } });
  publish(ctx(req).businessId, { type: "conversation.updated", conversationId: c.id });
  res.json(serializeConversation(updated));
});

conversationsRouter.post("/:conversationId/resume", async (req, res) => {
  const { userId } = ctx(req);
  const c = await load(req);
  if (c.mode === "AUTO") return void res.json(serializeConversation(c));
  const updated = await prisma.conversation.update({
    where: { id: c.id },
    data: {
      mode: "AUTO",
      takenOverById: null,
      handoffReason: null,
      modeChangedAt: new Date(),
      // Messages that arrived while a person was handling the chat are not auto-answered later.
      processedUpTo: new Date(),
    },
    include: conversationInclude,
  });
  await prisma.conversationEvent.create({ data: { conversationId: c.id, type: "RESUMED", actorId: userId } });
  publish(ctx(req).businessId, { type: "conversation.updated", conversationId: c.id });
  res.json(serializeConversation(updated));
});

const sendLimit = perUser("send", 60_000, 30, "You're sending messages too quickly. Wait a moment.");

conversationsRouter.post("/:conversationId/messages", sendLimit, async (req, res) => {
  const { businessId, userId } = ctx(req);
  const { text } = parse(z.object({ text: z.string().trim().min(1).max(4000) }), req.body);
  const c = await load(req);
  if (c.mode !== "HUMAN") throw conflict("Take over the conversation before replying");
  if (c.lead.status === "OPTED_OUT") throw conflict("This customer has opted out of messages");

  const message = await prisma.message.create({
    data: {
      businessId,
      conversationId: c.id,
      direction: "OUTBOUND",
      senderType: "USER",
      sentById: userId,
      text,
      sendState: "PENDING",
    },
    include: { sentBy: { select: { id: true, name: true } } },
  });
  await prisma.conversation.update({ where: { id: c.id }, data: { lastMessageAt: new Date() } });
  if (c.lead.status === "NEW") {
    await prisma.lead.update({
      where: { id: c.leadId },
      data: { status: "ENGAGED", statusSetById: userId, statusSetAt: new Date(), statusSetByAutomation: false },
    });
  }
  await outboundQueue().add("send", { businessId, messageId: message.id }, { attempts: 1 });
  publish(businessId, { type: "message.created", conversationId: c.id, messageId: message.id });
  res.status(201).json({
    kind: "message",
    id: message.id,
    createdAt: message.createdAt,
    direction: message.direction,
    senderType: message.senderType,
    sender: message.sentBy,
    text: message.text,
    messageType: message.messageType,
    sendState: message.sendState,
    error: null,
  });
});

/** Retry a failed outbound message. */
conversationsRouter.post("/:conversationId/messages/:messageId/retry", sendLimit, async (req, res) => {
  const { businessId } = ctx(req);
  const c = await load(req);
  const message = await prisma.message.findFirst({
    where: { id: param(req, "messageId"), conversationId: c.id, direction: "OUTBOUND" },
  });
  if (!message) throw notFound("Message not found");
  if (message.sendState !== "FAILED") throw conflict("Only failed messages can be retried");
  await prisma.message.update({ where: { id: message.id }, data: { sendState: "PENDING", error: null } });
  await outboundQueue().add("send", { businessId, messageId: message.id }, { attempts: 1 });
  res.status(202).json({ id: message.id, sendState: "PENDING" });
});

conversationsRouter.post("/:conversationId/close", async (req, res) => {
  const { userId } = ctx(req);
  const c = await load(req);
  const updated = await prisma.conversation.update({
    where: { id: c.id },
    data: { closedAt: c.closedAt ?? new Date(), mode: "AUTO", takenOverById: null, handoffReason: null },
    include: conversationInclude,
  });
  if (!c.closedAt) await prisma.conversationEvent.create({ data: { conversationId: c.id, type: "CLOSED", actorId: userId } });
  publish(ctx(req).businessId, { type: "conversation.updated", conversationId: c.id });
  res.json(serializeConversation(updated));
});

conversationsRouter.post("/:conversationId/reopen", async (req, res) => {
  const { userId } = ctx(req);
  const c = await load(req);
  const updated = await prisma.conversation.update({ where: { id: c.id }, data: { closedAt: null }, include: conversationInclude });
  if (c.closedAt) await prisma.conversationEvent.create({ data: { conversationId: c.id, type: "REOPENED", actorId: userId } });
  publish(ctx(req).businessId, { type: "conversation.updated", conversationId: c.id });
  res.json(serializeConversation(updated));
});

async function load(req: Parameters<typeof ctx>[0]): Promise<ConversationWithLead> {
  const { businessId } = ctx(req);
  const c = await prisma.conversation.findFirst({
    where: { id: param(req, "conversationId"), businessId },
    include: conversationInclude,
  });
  if (!c) throw notFound("Conversation not found");
  return c;
}

export function serializeConversation(c: ConversationWithLead) {
  return {
    id: c.id,
    state: displayState(c),
    mode: c.mode,
    handoffReason: c.handoffReason,
    modeChangedAt: c.modeChangedAt,
    takenOverBy: c.takenOverBy,
    closedAt: c.closedAt,
    lastMessageAt: c.lastMessageAt,
    lead: serializeLead(c.lead),
  };
}
