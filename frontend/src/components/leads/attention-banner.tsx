import { ArrowRight, Siren } from "lucide-react";
import { WaitingFor } from "./waiting-for";

interface AttentionBannerProps {
  count: number;
  hasMore: boolean;
  /** When the longest-waiting customer was handed off, if known. */
  oldestWaitingSince: string | null;
  /** True when the list is already filtered to these conversations. */
  active: boolean;
  onShow: () => void;
  onClear: () => void;
}

/**
 * Dashboard alert for conversations auto-reply handed to a person (FR-10).
 * Glass card with a red accent edge, so red signals urgency without taking
 * over the page; the action is the brand's lime CTA.
 */
export function AttentionBanner({ count, hasMore, oldestWaitingSince, active, onShow, onClear }: AttentionBannerProps) {
  if (count === 0 && !active) return null;
  const label = hasMore ? `${count}+` : String(count);
  return (
    <div
      role="status"
      className="glass relative flex flex-col gap-3 overflow-hidden rounded-[1.75rem] p-3 pl-4 sm:flex-row sm:items-center sm:rounded-full sm:pl-3"
    >
      {/* Red accent: a soft glow from the left edge. */}
      <span
        aria-hidden
        className="pointer-events-none absolute inset-y-0 left-0 w-2/5 bg-[radial-gradient(80%_120%_at_0%_50%,rgb(229_55_43/0.16),transparent_70%)]"
      />
      <div className="relative flex min-w-0 flex-1 items-center gap-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-danger text-on-danger shadow-[0_6px_18px_-6px_rgb(217_45_32/0.7)]">
          <Siren className="size-[18px] animate-pulse-dot" aria-hidden />
        </span>
        <div className="min-w-0">
          <p className="text-[15px] leading-tight font-medium">
            {count === 0
              ? "No conversations need a person right now"
              : `${label} ${count === 1 ? "conversation needs" : "conversations need"} a person`}
          </p>
          <p className="text-[13px] text-ink-muted">
            {count > 0 && oldestWaitingSince ? (
              <WaitingFor since={oldestWaitingSince} prefix="Longest wait" className="font-medium text-danger-text" />
            ) : null}
            {/* The explanation is desktop-only; on phones the wait time says enough. */}
            <span className="hidden sm:inline">
              {count > 0 && oldestWaitingSince ? " · " : ""}
              Auto-reply paused and is waiting for someone to take over.
            </span>
          </p>
        </div>
      </div>
      <button
        type="button"
        onClick={active ? onClear : onShow}
        className="relative inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-full bg-lime px-5 text-sm font-medium text-on-lime transition-colors hover:bg-lime-strong"
      >
        {active ? "Show all leads" : "Review now"}
        {active ? null : <ArrowRight className="size-4" aria-hidden />}
      </button>
    </div>
  );
}
