// Chat sync: bring the chats on the phone in as leads and sort them.
import { Router } from "express";
import { z } from "zod";
import { prisma } from "../../db/prisma.js";
import { connectionQueue } from "../../queue/index.js";
import { publish } from "../../realtime/events.js";
import { requirePermission } from "../auth.js";
import { badRequest, conflict, ctx, notFound, param, parse } from "../http.js";

export const syncRouter = Router({ mergeParams: true });
syncRouter.use(requirePermission("connection:manage"));

async function summary(businessId: string) {
  const [sync, needsReview] = await Promise.all([
    prisma.chatSync.findUnique({ where: { businessId } }),
    prisma.lead.count({ where: { businessId, needsReview: true } }),
  ]);
  return {
    status: sync?.status ?? "NOT_STARTED",
    sortMode: sync?.sortMode ?? null,
    consentAt: sync?.consentAt ?? null,
    chatsFound: sync?.chatsFound ?? 0,
    chatsSorted: sync?.chatsSorted ?? 0,
    needsReview,
    startedAt: sync?.startedAt ?? null,
    finishedAt: sync?.finishedAt ?? null,
  };
}

syncRouter.get("/", async (req, res) => {
  res.json(await summary(ctx(req).businessId));
});

syncRouter.post("/", async (req, res) => {
  const { businessId, userId } = ctx(req);
  const body = parse(z.object({ sortMode: z.enum(["MANUAL", "AUTOMATIC"]), consent: z.boolean().default(false) }), req.body);
  if (body.sortMode === "AUTOMATIC" && !body.consent) throw badRequest("consent: Agree to let Skillboost read your recent chats before choosing automatic sorting");

  const [sync, conn] = await Promise.all([
    prisma.chatSync.findUnique({ where: { businessId } }),
    prisma.whatsAppConnection.findUnique({ where: { businessId } }),
  ]);
  if (sync?.status === "SYNCING" || sync?.status === "SORTING") throw conflict("A sync is already running");
  if (conn?.status !== "CONNECTED") throw conflict("Connect WhatsApp before syncing your chats");

  const data = {
    status: "SYNCING" as const,
    sortMode: body.sortMode,
    consentAt: body.sortMode === "AUTOMATIC" ? new Date() : null,
    chatsFound: 0,
    chatsSorted: 0,
    startedAt: new Date(),
    finishedAt: null,
  };
  await prisma.chatSync.upsert({ where: { businessId }, create: { businessId, ...data }, update: data });
  // WhatsApp only shares history when a phone is linked, so the number is unlinked and a QR appears to scan again.
  await connectionQueue().add("relink", { businessId, action: "relink" }, { attempts: 1 });
  await prisma.auditLog.create({ data: { businessId, actorId: userId, action: "sync.start", target: body.sortMode } });
  publish(businessId, { type: "sync.updated" });
  res.status(202).json(await summary(businessId));
});

syncRouter.post("/cancel", async (req, res) => {
  const { businessId, userId } = ctx(req);
  const sync = await prisma.chatSync.findUnique({ where: { businessId } });
  if (sync && (sync.status === "SYNCING" || sync.status === "SORTING")) {
    await prisma.chatSync.update({ where: { businessId }, data: { status: sync.finishedAt ? "DONE" : "NOT_STARTED" } });
    await prisma.auditLog.create({ data: { businessId, actorId: userId, action: "sync.cancel" } });
    publish(businessId, { type: "sync.updated" });
  }
  res.json(await summary(businessId));
});

syncRouter.get("/review", async (req, res) => {
  const { businessId } = ctx(req);
  const leads = await prisma.lead.findMany({
    where: { businessId, needsReview: true },
    orderBy: { lastMessageAt: "desc" },
    take: 200,
    include: { conversation: { select: { id: true, messages: { orderBy: { createdAt: "desc" }, take: 1, select: { text: true } } } } },
  });
  res.json({
    items: leads.map((l) => ({
      leadId: l.id,
      conversationId: l.conversation?.id ?? null,
      name: l.name ?? l.profileName ?? l.phone ?? null,
      phone: l.phone,
      suggestedStatus: l.suggestedStatus,
      confidence: l.suggestedConfidence,
      lastMessage: l.conversation?.messages[0]?.text.slice(0, 200) ?? "",
    })),
  });
});

syncRouter.post("/review/:leadId", async (req, res) => {
  const { businessId, userId } = ctx(req);
  const { status } = parse(z.object({ status: z.enum(["NEW", "ENGAGED", "FOLLOW_UP", "CONVERTED", "LOST", "OPTED_OUT"]) }), req.body);
  const lead = await prisma.lead.findFirst({ where: { id: param(req, "leadId"), businessId, needsReview: true } });
  if (!lead) throw notFound("This chat isn't waiting for review");
  await prisma.lead.update({
    where: { id: lead.id },
    data: {
      status,
      statusSetAt: new Date(),
      statusSetById: userId,
      statusSetByAutomation: false,
      needsReview: false,
      suggestedStatus: null,
      suggestedConfidence: null,
      ...(status === "OPTED_OUT" ? { optIn: "OPTED_OUT" as const } : {}),
    },
  });
  publish(businessId, { type: "sync.updated" });
  res.json(await summary(businessId));
});
