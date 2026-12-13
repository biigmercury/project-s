"use client";

import { useNotifications } from "@/features/notifications/use-notifications";
import { cn } from "@/lib/cn";
import { AttentionBadge } from "./attention-badge";
import { FollowUpBadge } from "./follow-up-badge";
import type { NavItem } from "./nav-items";

/** The count bubble for a nav item, if it has one. */
export function NavBadge({ item, className }: { item: NavItem; className?: string }) {
  if (item.badge === "attention") return <AttentionBadge className={className} />;
  if (item.badge === "followUps") return <FollowUpBadge className={className} />;
  if (item.badge === "notifications") return <UnreadBadge className={className} />;
  return null;
}

function UnreadBadge({ className }: { className?: string }) {
  const unread = useNotifications().data?.unread ?? 0;
  if (!unread) return null;
  return (
    <span
      className={cn(
        "inline-flex min-w-5 items-center justify-center rounded-full bg-danger px-1.5 text-[11px] leading-5 font-semibold text-on-danger",
        className,
      )}
    >
      {unread > 99 ? "99+" : unread}
      <span className="sr-only"> unread</span>
    </span>
  );
}
