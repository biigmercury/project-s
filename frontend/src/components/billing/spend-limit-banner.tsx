"use client";

import Link from "next/link";
import { Wallet } from "lucide-react";
import { cn } from "@/lib/cn";
import { formatMoney } from "@/lib/format";
import { currentMonth, useBilling } from "@/features/billing/use-billing";
import { useWorkspace } from "@/lib/session/session-context";

/** Warn at 90% of the month's limit. */
const NEAR = 0.9;

/**
 * Dashboard notice when this month's spend nears or passes the Owner's limit,
 * so nobody is surprised when broadcasts and follow-ups stop going out.
 */
export function SpendLimitBanner() {
  const { can, role } = useWorkspace();
  const billing = useBilling(currentMonth(), { enabled: can("billing:view") });
  const b = billing.data;
  if (!b?.limitMinor) return null;
  const ratio = b.spentMinor / b.limitMinor;
  if (ratio < NEAR) return null;

  const over = ratio >= 1;
  const blocking = over && b.limitAction === "BLOCK";
  const text = blocking
    ? "This month's spending limit is reached. Broadcasts and scheduled follow-ups are paused until next month or until the limit is raised."
    : over
      ? "This month's spending limit is reached. Messages still go out, but you're now over budget."
      : `You've used ${Math.floor(ratio * 100)}% of this month's spending limit.`;

  return (
    <div
      role={over ? "alert" : "status"}
      className={cn(
        "flex flex-col gap-3 rounded-3xl px-5 py-4 sm:flex-row sm:items-center",
        over ? "bg-danger-soft text-danger-text" : "bg-warning-soft text-ink",
      )}
    >
      <Wallet className="size-5 shrink-0" aria-hidden />
      <p className="min-w-0 flex-1 text-sm">
        {text}{" "}
        <span className="whitespace-nowrap text-ink-muted">
          {formatMoney(b.spentMinor, b.currency)} of {formatMoney(b.limitMinor, b.currency)}
        </span>
      </p>
      <Link href="/billing" className="shrink-0 text-sm font-medium underline underline-offset-4">
        {role === "OWNER" ? "Review limit" : "See costs"}
      </Link>
    </div>
  );
}
