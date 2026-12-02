import type { LeadStatus } from "@/lib/api/types";
import { LEAD_STATUS_SHORT_LABEL } from "@/lib/domain/lead-status";
import { cn } from "@/lib/cn";

const DOT: Record<LeadStatus, string> = {
  NEW: "bg-sky-400",
  ENGAGED: "bg-ink",
  FOLLOW_UP: "bg-warning",
  CONVERTED: "bg-lime",
  LOST: "bg-ink-subtle",
  OPTED_OUT: "bg-ink-subtle",
};

interface StatusBadgeProps {
  status: LeadStatus;
  /** On the always-dark lead cards. */
  onDark?: boolean;
  className?: string;
}

export function StatusBadge({ status, onDark = false, className }: StatusBadgeProps) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium whitespace-nowrap",
        onDark ? "bg-black/45 text-white/90 ring-1 ring-white/10 backdrop-blur-sm" : "bg-surface-3 text-ink",
        className,
      )}
    >
      <span
        aria-hidden
        className={cn("size-1.5 rounded-full", onDark && status === "ENGAGED" ? "bg-white" : DOT[status])}
      />
      <span>
        <span className="sr-only">Status: </span>
        {LEAD_STATUS_SHORT_LABEL[status]}
      </span>
    </span>
  );
}
