"use client";

import { useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { BellRing, CheckCheck, Smartphone } from "lucide-react";
import { describeError } from "@/lib/api/errors";
import type { NotificationSettings } from "@/lib/api/types";
import { formatRelativeShort } from "@/lib/format";
import { cn } from "@/lib/cn";
import { enablePush, notificationPermission, pushSupport } from "@/lib/pwa/push";
import {
  useMarkNotificationsRead,
  useNotifications,
  useNotificationSettings,
  useUpdateNotificationSettings,
} from "@/features/notifications/use-notifications";
import { Button } from "@/components/ui/button";
import { SectionCard } from "@/components/ui/section-card";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";

const noop = () => () => {};

/** Every role can open this: it's your own notifications, not business settings. */
export function NotificationsView() {
  const notifications = useNotifications();
  const markRead = useMarkNotificationsRead();
  const settings = useNotificationSettings();
  const update = useUpdateNotificationSettings();
  const support = useSyncExternalStore(noop, pushSupport, () => "unsupported" as const);
  const initialPermission = useSyncExternalStore(noop, notificationPermission, () => "unsupported" as const);
  const [permission, setPermission] = useState<NotificationPermission | "unsupported" | null>(null);
  const [enabling, setEnabling] = useState(false);
  const currentPermission = permission ?? initialPermission;

  const toggle = (key: keyof NotificationSettings) => (value: boolean) => update.mutate({ [key]: value });

  return (
    <div className="reveal-children mx-auto max-w-3xl space-y-6">
      <div className="space-y-1">
        <h1 className="font-display text-2xl font-medium tracking-tight md:text-[1.75rem]">Notifications</h1>
        <p className="text-sm text-ink-muted">When a customer needs a person, everyone who can take over gets a ping. The first to take over gets the chat.</p>
      </div>

      <SectionCard title="Phone and computer notifications" description="Get pings even when Skillboost isn't open.">
        {support === "needs-install" ? (
          <div className="flex gap-3 rounded-2xl bg-surface-3 p-3 text-sm">
            <Smartphone className="mt-0.5 size-4 shrink-0 text-ink-muted" aria-hidden />
            <p>
              On iPhone and iPad, add Skillboost to your Home Screen first: tap the Share button in your browser, then <strong>Add to Home Screen</strong>. Open it from
              there and come back to this page.
            </p>
          </div>
        ) : support === "unsupported" ? (
          <p className="text-sm text-ink-muted">This browser can&apos;t show notifications. You&apos;ll still see pings in the app.</p>
        ) : currentPermission === "granted" ? (
          <p className="flex items-center gap-2 text-sm">
            <BellRing className="size-4 text-lime-text" aria-hidden />
            Notifications are on for this device.
          </p>
        ) : currentPermission === "denied" ? (
          <p className="text-sm text-ink-muted">
            Notifications are blocked for this site. Allow them in your browser&apos;s site settings, then reload this page.
          </p>
        ) : (
          <Button
            variant="primary"
            loading={enabling}
            icon={<BellRing className="size-4" aria-hidden />}
            onClick={async () => {
              setEnabling(true);
              try {
                setPermission(await enablePush());
              } finally {
                setEnabling(false);
              }
            }}
          >
            Turn on notifications
          </Button>
        )}
      </SectionCard>

      <SectionCard title="What to ping me about">
        {settings.data ? (
          <div className="space-y-4">
            <Switch checked={settings.data.needsPerson} onChange={toggle("needsPerson")} label="A customer needs a person" description="When auto-reply hands a chat to the team." />
            <Switch checked={settings.data.handedBack} onChange={toggle("handedBack")} label="A chat is handed back" description="When a teammate hands a chat back to the queue." />
            <Switch checked={settings.data.broadcastDone} onChange={toggle("broadcastDone")} label="My broadcast finished" description="With delivered and failed counts." />
            <Switch checked={settings.data.sound} onChange={toggle("sound")} label="Play a sound" description="A short chime for pings while the app is open." />
            {update.error ? (
              <p role="alert" className="text-sm text-danger-text">
                {describeError(update.error)}
              </p>
            ) : null}
          </div>
        ) : (
          <Skeleton className="h-40 w-full rounded-2xl" />
        )}
      </SectionCard>

      <SectionCard
        title="Recent"
        action={
          notifications.data?.unread ? (
            <Button variant="ghost" size="sm" icon={<CheckCheck className="size-4" aria-hidden />} onClick={() => markRead.mutate({ all: true })}>
              Mark all read
            </Button>
          ) : undefined
        }
      >
        {notifications.data ? (
          notifications.data.items.length ? (
            <ul className="divide-y divide-line">
              {notifications.data.items.map((n) => (
                <li key={n.id} className="flex items-start gap-3 py-3">
                  <span className={cn("mt-1.5 size-2 shrink-0 rounded-full", n.readAt ? "bg-transparent" : "bg-danger")} aria-label={n.readAt ? undefined : "Unread"} />
                  <div className="min-w-0 flex-1">
                    {n.conversationId ? (
                      <Link
                        href={`/conversations/${n.conversationId}`}
                        onClick={() => !n.readAt && markRead.mutate({ ids: [n.id] })}
                        className={cn("text-sm hover:underline", !n.readAt && "font-medium")}
                      >
                        {n.text}
                      </Link>
                    ) : (
                      <p className={cn("text-sm", !n.readAt && "font-medium")}>{n.text}</p>
                    )}
                    <p className="text-xs text-ink-subtle">{formatRelativeShort(n.createdAt)}</p>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-ink-muted">
              No pings yet. Customers who need a person, hand-backs, finished broadcasts and imports show up here.
            </p>
          )
        ) : (
          <Skeleton className="h-32 w-full rounded-2xl" />
        )}
      </SectionCard>
    </div>
  );
}
