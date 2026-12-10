"use client";

import { useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Bell, CheckCheck, Hand, Megaphone, Siren, Undo2, Upload, Wallet, X } from "lucide-react";
import type { AppNotification, NotificationType } from "@/lib/api/types";
import { formatRelativeShort } from "@/lib/format";
import { cn } from "@/lib/cn";
import { playPing, showLocalNotification } from "@/lib/pwa/push";
import { useMarkNotificationsRead, useNotifications, useNotificationSettings } from "@/features/notifications/use-notifications";
import { Button } from "@/components/ui/button";

const ICONS: Record<NotificationType, typeof Bell> = {
  NEEDS_PERSON: Siren,
  HANDED_BACK: Undo2,
  BROADCAST_DONE: Megaphone,
  IMPORT_DONE: Upload,
  SPEND_LIMIT: Wallet,
};

function hrefOf(n: AppNotification): string {
  if (n.conversationId) return `/conversations/${n.conversationId}`;
  if (n.type === "BROADCAST_DONE") return "/broadcasts";
  if (n.type === "SPEND_LIMIT") return "/billing";
  if (n.type === "IMPORT_DONE") return "/contacts";
  return "/notifications";
}

/** Header bell: the in-app notification list. Every staff member gets "needs a person" pings. */
export function NotificationBell() {
  const router = useRouter();
  const notifications = useNotifications();
  const markRead = useMarkNotificationsRead();
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const unread = notifications.data?.unread ?? 0;

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        buttonRef.current?.focus();
      }
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  const openItem = (n: AppNotification) => {
    if (!n.readAt) markRead.mutate({ ids: [n.id] });
    setOpen(false);
    router.push(hrefOf(n));
  };

  return (
    <div ref={rootRef} className="relative">
      <button
        ref={buttonRef}
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        aria-label={unread ? `Notifications, ${unread} unread` : "Notifications"}
        onClick={() => setOpen((v) => !v)}
        className={cn("relative flex size-10 items-center justify-center rounded-full transition-colors hover:bg-surface-3", open && "bg-surface-3")}
      >
        <Bell className="size-5" aria-hidden />
        {unread ? (
          <span className="absolute top-1 right-1 flex min-w-4 items-center justify-center rounded-full bg-danger px-1 text-[10px] leading-4 font-semibold text-on-danger">
            {unread > 9 ? "9+" : unread}
          </span>
        ) : null}
      </button>

      {open ? (
        <div id={panelId} className="glass-menu absolute top-full right-0 z-40 mt-2 w-[min(22rem,calc(100vw-2rem))] rounded-card p-2">
          <div className="flex items-center justify-between px-2 py-1.5">
            <h2 className="text-sm font-medium">Notifications</h2>
            {unread ? (
              <Button variant="ghost" size="sm" icon={<CheckCheck className="size-4" aria-hidden />} onClick={() => markRead.mutate({ all: true })}>
                Mark all read
              </Button>
            ) : null}
          </div>
          <ul className="max-h-[60vh] overflow-y-auto">
            {notifications.data?.items.length ? (
              notifications.data.items.slice(0, 20).map((n) => {
                const Icon = ICONS[n.type];
                return (
                  <li key={n.id}>
                    <button
                      type="button"
                      onClick={() => openItem(n)}
                      className="flex w-full items-start gap-3 rounded-2xl px-2 py-2.5 text-left transition-colors hover:bg-surface-3/70"
                    >
                      <span
                        className={cn(
                          "mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full",
                          n.type === "NEEDS_PERSON" || n.type === "HANDED_BACK" ? "bg-danger-soft text-danger-text" : "bg-surface-3 text-ink-muted",
                        )}
                      >
                        <Icon className="size-4" aria-hidden />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className={cn("block text-sm", !n.readAt && "font-medium")}>{n.text}</span>
                        <span className="text-xs text-ink-subtle">{formatRelativeShort(n.createdAt)}</span>
                      </span>
                      {!n.readAt ? <span className="mt-2 size-2 shrink-0 rounded-full bg-danger" aria-label="Unread" /> : null}
                    </button>
                  </li>
                );
              })
            ) : (
              <li className="px-2 py-6 text-center text-sm text-ink-muted">
                {notifications.isPending ? "Loading…" : "Nothing yet. You'll get a ping here when a customer needs a person."}
              </li>
            )}
          </ul>
          <div className="border-t border-line px-2 pt-2">
            <Link href="/notifications" onClick={() => setOpen(false)} className="block rounded-xl px-2 py-2 text-sm font-medium text-ink-muted hover:bg-surface-3/70 hover:text-ink">
              See all and notification settings
            </Link>
          </div>
        </div>
      ) : null}
    </div>
  );
}

/**
 * The "needs a person" ping: a chime and a toast when a new one arrives (first
 * come, first served), and a system notification when the app is in the background.
 */
export function NotificationPinger() {
  const router = useRouter();
  const notifications = useNotifications();
  const settings = useNotificationSettings();
  const markRead = useMarkNotificationsRead();
  const seen = useRef<Set<string> | null>(null);
  const [toast, setToast] = useState<AppNotification | null>(null);

  useEffect(() => {
    const items = notifications.data?.items;
    if (!items) return;
    // First load: everything already there counts as seen, so a reload doesn't re-ping.
    if (!seen.current) {
      seen.current = new Set(items.map((n) => n.id));
      return;
    }
    const fresh = items.filter((n) => !n.readAt && !seen.current!.has(n.id));
    for (const n of items) seen.current.add(n.id);
    const ping = fresh.find((n) => n.type === "NEEDS_PERSON" || n.type === "HANDED_BACK") ?? fresh[0];
    if (!ping) return;
    if (settings.data?.sound !== false) playPing();
    setToast(ping);
    if (document.hidden) void showLocalNotification("A customer needs a person", ping.text, hrefOf(ping), ping.conversationId ?? ping.id);
  }, [notifications.data, settings.data]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 12_000);
    return () => clearTimeout(t);
  }, [toast]);

  if (!toast) return null;
  const urgent = toast.type === "NEEDS_PERSON" || toast.type === "HANDED_BACK";
  return (
    <div
      role="alert"
      className="fixed inset-x-3 bottom-24 z-50 mx-auto flex max-w-sm items-start gap-3 rounded-card border border-line bg-surface-2 p-3 shadow-2xl md:right-6 md:bottom-6 md:left-auto md:mx-0"
    >
      <span className={cn("flex size-9 shrink-0 items-center justify-center rounded-full", urgent ? "bg-danger text-on-danger" : "bg-lime text-on-lime")}>
        {urgent ? <Siren className="size-4" aria-hidden /> : <Bell className="size-4" aria-hidden />}
      </span>
      <div className="min-w-0 flex-1 space-y-2">
        <p className="text-sm font-medium">{toast.text}</p>
        <Button
          size="sm"
          variant="primary"
          icon={urgent ? <Hand className="size-4" aria-hidden /> : undefined}
          onClick={() => {
            markRead.mutate({ ids: [toast.id] });
            setToast(null);
            router.push(hrefOf(toast));
          }}
        >
          {urgent ? "Open and take over" : "Open"}
        </Button>
      </div>
      <button type="button" onClick={() => setToast(null)} aria-label="Dismiss" className="rounded-full p-1.5 text-ink-muted hover:bg-surface-3 hover:text-ink">
        <X className="size-4" aria-hidden />
      </button>
    </div>
  );
}
