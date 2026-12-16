// In-app notifications and Web Push. One row per person, so each can read and clear their own.
import * as webpush from "web-push";
import { env } from "../config/env.js";
import { prisma } from "../db/prisma.js";
import type { NotificationType } from "../generated/prisma/enums.js";
import { permissionsFor, type Permission } from "../api/permissions.js";
import { logger } from "../lib/logger.js";
import { publish } from "../realtime/events.js";

export interface PushPayload {
  title: string;
  body: string;
  url: string;
  tag: string;
}

let configured: boolean | null = null;
export function pushConfigured(): boolean {
  if (configured === null) {
    const { VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT } = env();
    configured = !!(VAPID_PUBLIC_KEY && VAPID_PRIVATE_KEY);
    if (configured) webpush.setVapidDetails(VAPID_SUBJECT, VAPID_PUBLIC_KEY!, VAPID_PRIVATE_KEY!);
  }
  return configured;
}

const PREF_FOR: Partial<Record<NotificationType, "needsPerson" | "handedBack" | "broadcastDone">> = {
  NEEDS_PERSON: "needsPerson",
  HANDED_BACK: "handedBack",
  BROADCAST_DONE: "broadcastDone",
};

/** Members of a business who hold a permission. */
export async function membersWith(businessId: string, permission: Permission) {
  const members = await prisma.membership.findMany({ where: { businessId }, include: { customRole: true } });
  return members.filter((m) => permissionsFor(m.role, m.customRole).includes(permission)).map((m) => m.userId);
}

export interface NotifyInput {
  type: NotificationType;
  text: string;
  conversationId?: string | null;
  /** Browser push title and body; defaults to the text. */
  push?: { title: string; body: string };
}

/** Create a notification for each user (skipping anyone who turned that kind off) and push it. */
export async function notifyUsers(businessId: string, userIds: string[], input: NotifyInput): Promise<void> {
  if (userIds.length === 0) return;
  const pref = PREF_FOR[input.type];
  const prefs = pref ? await prisma.notificationPref.findMany({ where: { businessId, userId: { in: userIds } } }) : [];
  const off = new Set(prefs.filter((p) => pref && p[pref] === false).map((p) => p.userId));
  const targets = userIds.filter((id) => !off.has(id));
  if (targets.length === 0) return;

  await prisma.notification.createMany({
    data: targets.map((userId) => ({
      businessId,
      userId,
      type: input.type,
      conversationId: input.conversationId ?? null,
      text: input.text,
    })),
  });
  publish(businessId, { type: "notification.created" });

  if (!pushConfigured()) return;
  const payload: PushPayload = {
    title: input.push?.title ?? input.text,
    body: input.push?.body ?? "",
    url: input.conversationId ? `/conversations/${input.conversationId}` : "/",
    tag: input.conversationId ?? input.type,
  };
  const subs = await prisma.pushSubscription.findMany({ where: { userId: { in: targets } } });
  await Promise.all(
    subs.map(async (s) => {
      try {
        await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify(payload));
      } catch (err) {
        const status = (err as { statusCode?: number }).statusCode;
        if (status === 404 || status === 410) await prisma.pushSubscription.delete({ where: { id: s.id } }).catch(() => {});
        else logger.warn({ status, err: String(err) }, "push failed");
      }
    }),
  );
}

/** A chat needs a person: tell everyone who can take it over. */
export async function notifyNeedsPerson(businessId: string, conversationId: string, excludeUserId?: string): Promise<void> {
  const convo = await prisma.conversation.findUnique({
    where: { id: conversationId },
    include: { lead: { select: { name: true, profileName: true, phone: true } } },
  });
  if (!convo) return;
  const who = convo.lead.name ?? convo.lead.profileName ?? convo.lead.phone ?? "A customer";
  const reason = convo.handoffReason;
  const users = (await membersWith(businessId, "conversation:takeover")).filter((id) => id !== excludeUserId);
  await notifyUsers(businessId, users, {
    type: "NEEDS_PERSON",
    conversationId,
    text: reason ? `${who} needs a person: ${reason.charAt(0).toLowerCase()}${reason.slice(1)}` : `${who} needs a person`,
    push: { title: `${who} needs a person`, body: reason ?? "" },
  });
}
