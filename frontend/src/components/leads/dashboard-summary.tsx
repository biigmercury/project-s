import Link from "next/link";
import { cn } from "@/lib/cn";

interface DashboardSummaryProps {
  needsHuman: { count: number; hasMore: boolean } | undefined;
  /** The signed-in user's own follow-ups; undefined while loading or without access. */
  followUps: { overdue: number; today: number; hasMore: boolean } | undefined;
  onShowNeedsHuman: () => void;
}

const plus = (n: number, more: boolean) => (more ? `${n}+` : String(n));

function Dot({ className }: { className: string }) {
  return <span aria-hidden className={cn("size-2 shrink-0 rounded-full", className)} />;
}

/**
 * One line under the page title saying what needs doing now, in place of
 * repeating the workspace name (the header switcher already shows it).
 */
export function DashboardSummary({ needsHuman, followUps, onShowNeedsHuman }: DashboardSummaryProps) {
  if (!needsHuman) return <p className="h-5" aria-hidden />;
  const caughtUp = needsHuman.count === 0 && (!followUps || (followUps.overdue === 0 && followUps.today === 0));
  const item = "inline-flex items-center gap-1.5 rounded-full transition-colors hover:text-ink";

  return (
    <p className="flex min-h-5 flex-wrap items-center gap-x-4 gap-y-1 text-sm text-ink-muted">
      {needsHuman.count > 0 ? (
        <button type="button" onClick={onShowNeedsHuman} className={cn(item, "font-medium text-danger-text")}>
          <Dot className="bg-danger-text" />
          {plus(needsHuman.count, needsHuman.hasMore)} {needsHuman.count === 1 ? "needs" : "need"} a person
        </button>
      ) : null}
      {followUps && followUps.overdue > 0 ? (
        <Link href="/follow-ups" className={cn(item, "font-medium text-danger-text")}>
          <Dot className="bg-danger-text" />
          {plus(followUps.overdue, followUps.hasMore)} of your follow-ups overdue
        </Link>
      ) : null}
      {followUps && followUps.today > 0 ? (
        <Link href="/follow-ups" className={cn(item, "text-warning")}>
          <Dot className="bg-warning" />
          {followUps.today} {followUps.today === 1 ? "follow-up" : "follow-ups"} due today
        </Link>
      ) : null}
      {caughtUp ? (
        <span className="inline-flex items-center gap-1.5">
          <Dot className="bg-lime" />
          All caught up
        </span>
      ) : null}
    </p>
  );
}
