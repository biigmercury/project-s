"use client";

import { useNeedsHumanCount } from "@/features/conversations/use-conversations";
import { cn } from "@/lib/cn";

/** Red count bubble for conversations waiting on a person (FR-10 dashboard alert). */
export function AttentionBadge({ className }: { className?: string }) {
  const { data } = useNeedsHumanCount();
  if (!data || data.count === 0) return null;
  const label = data.hasMore || data.count > 99 ? "99+" : String(data.count);
  return (
    // Remounts on a new count, so the bubble pops.
    <span
      key={label}
      className={cn(
        "inline-flex min-w-5 animate-pop items-center justify-center rounded-full bg-danger px-1.5 text-[11px] leading-5 font-semibold text-on-danger",
        className,
      )}
    >
      {label}
      <span className="sr-only"> conversations need a person</span>
    </span>
  );
}
