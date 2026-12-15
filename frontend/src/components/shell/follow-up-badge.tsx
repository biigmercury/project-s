"use client";

import { useMyFollowUpsDue } from "@/features/follow-ups/use-follow-ups";
import { cn } from "@/lib/cn";

/** Amber count of the signed-in user's overdue follow-ups (red is kept for "needs a person"). */
export function FollowUpBadge({ className }: { className?: string }) {
  const due = useMyFollowUpsDue();
  if (!due || due.overdue === 0) return null;
  const label = due.overdue > 99 ? "99+" : String(due.overdue);
  return (
    // Remounts on a new count, so the bubble pops.
    <span
      key={label}
      className={cn(
        "inline-flex min-w-5 animate-pop items-center justify-center rounded-full bg-warning px-1.5 text-[11px] leading-5 font-semibold text-canvas",
        className,
      )}
    >
      {label}
      <span className="sr-only"> of your follow-ups overdue</span>
    </span>
  );
}
