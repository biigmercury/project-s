import { CircleCheck, CircleHelp, CircleSlash } from "lucide-react";
import type { OptInStatus } from "@/lib/api/types";
import { cn } from "@/lib/cn";

export const OPT_IN_LABEL: Record<OptInStatus, string> = {
  OPTED_IN: "Opted in",
  UNKNOWN: "No opt-in",
  OPTED_OUT: "Opted out",
};

export const OPT_IN_HELP: Record<OptInStatus, string> = {
  OPTED_IN: "Can get broadcasts and follow-ups.",
  UNKNOWN: "Imported without proof they messaged first. Skipped by broadcasts and follow-ups.",
  OPTED_OUT: "Sent STOP. Gets no automated messages.",
};

/** Whether a contact can get broadcasts and follow-ups (PRD v4 opt-in rules). */
export function OptInBadge({ status, className }: { status: OptInStatus; className?: string }) {
  const Icon = status === "OPTED_IN" ? CircleCheck : status === "OPTED_OUT" ? CircleSlash : CircleHelp;
  return (
    <span
      title={OPT_IN_HELP[status]}
      className={cn(
        "inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium whitespace-nowrap",
        status === "OPTED_IN" ? "bg-lime-soft text-lime-text" : status === "OPTED_OUT" ? "bg-danger-soft text-danger-text" : "bg-surface-3 text-ink-muted",
        className,
      )}
    >
      <Icon className="size-3.5" aria-hidden />
      {OPT_IN_LABEL[status]}
    </span>
  );
}
