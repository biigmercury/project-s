// In-app notifications (per user, per business) and browser push subscriptions.
import { Router } from "express";
import { z } from "zod";
import { env } from "../../config/env.js";
import { prisma } from "../../db/prisma.js";
import { pushConfigured } from "../../notifications/index.js";
import { ctx, parse } from "../http.js";

export const notificationsRouter = Router({ mergeParams: true });
export const pushRouter = Router();

notificationsRouter.get("/", async (req, res) => {
  const { businessId, userId } = ctx(req);
  const { unread } = parse(z.object({ unread: z.enum(["true", "false"]).optional() }), req.query);
  const [items, unreadCount] = await Promise.all([
    prisma.notification.findMany({
      where: { businessId, userId, ...(unread === "true" ? { readAt: null } : {}) },
      orderBy: { createdAt: "desc" },
      take: 50,
      select: { id: true, type: true, conversationId: true, text: true, createdAt: true, readAt: true },
    }),
    prisma.notification.count({ where: { businessId, userId, readAt: null } }),
  ]);
  res.json({ items, unread: unreadCount });
});

notificationsRouter.post("/read", async (req, res) => {
  const { businessId, userId } = ctx(req);
  const body = parse(z.union([z.object({ all: z.literal(true) }), z.object({ ids: z.array(z.string()).max(200) })]), req.body);
  await prisma.notification.updateMany({
    where: { businessId, userId, readAt: null, ...("ids" in body ? { id: { in: body.ids } } : {}) },
    data: { readAt: new Date() },
  });
  res.status(204).end();
});

const prefsOf = (p: { needsPerson: boolean; handedBack: boolean; broadcastDone: boolean; sound: boolean }) => ({
  needsPerson: p.needsPerson,
  handedBack: p.handedBack,
  broadcastDone: p.broadcastDone,
  sound: p.sound,
});

notificationsRouter.get("/settings", async (req, res) => {
  const { businessId, userId } = ctx(req);
  const p = await prisma.notificationPref.findUnique({ where: { businessId_userId: { businessId, userId } } });
  res.json(prefsOf(p ?? { needsPerson: true, handedBack: true, broadcastDone: true, sound: true }));
});

notificationsRouter.patch("/settings", async (req, res) => {
  const { businessId, userId } = ctx(req);
  const body = parse(
    z.object({ needsPerson: z.boolean(), handedBack: z.boolean(), broadcastDone: z.boolean(), sound: z.boolean() }).partial(),
    req.body,
  );
  const p = await prisma.notificationPref.upsert({
    where: { businessId_userId: { businessId, userId } },
    create: { businessId, userId, ...body },
    update: body,
  });
  res.json(prefsOf(p));
});

// Not under /businesses: a browser subscription belongs to the person, whichever business they're in.
pushRouter.get("/public-key", (_req, res) => {
  res.json({ key: pushConfigured() ? (env().VAPID_PUBLIC_KEY ?? null) : null });
});

const subscription = z.object({ endpoint: z.url().max(1000), keys: z.object({ p256dh: z.string().min(1).max(200), auth: z.string().min(1).max(100) }) });

pushRouter.post("/subscribe", async (req, res) => {
  const sub = parse(subscription, req.body);
  const userId = req.auth!.userId;
  await prisma.pushSubscription.upsert({
    where: { endpoint: sub.endpoint },
    create: { userId, endpoint: sub.endpoint, p256dh: sub.keys.p256dh, auth: sub.keys.auth },
    update: { userId, p256dh: sub.keys.p256dh, auth: sub.keys.auth },
  });
  res.status(204).end();
});

pushRouter.delete("/subscribe", async (req, res) => {
  const { endpoint } = parse(z.object({ endpoint: z.string().min(1) }), req.body);
  await prisma.pushSubscription.deleteMany({ where: { endpoint, userId: req.auth!.userId } });
  res.status(204).end();
});
