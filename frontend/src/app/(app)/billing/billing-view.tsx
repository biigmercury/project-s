"use client";

import { useId, useState, type FormEvent } from "react";
import { AlertTriangle, ChevronLeft, ChevronRight, Pencil } from "lucide-react";
import { describeError } from "@/lib/api/errors";
import type { CostCategory } from "@/lib/api/types";
import { cn } from "@/lib/cn";
import { formatMoney } from "@/lib/format";
import { useWorkspace } from "@/lib/session/session-context";
import { currentMonth, useBilling, useSetSpendLimit } from "@/features/billing/use-billing";
import { Button } from "@/components/ui/button";
import { Field, inputClass } from "@/components/ui/field";
import { Modal } from "@/components/ui/modal";
import { SectionCard } from "@/components/ui/section-card";
import { Skeleton } from "@/components/ui/skeleton";
import { ErrorState } from "@/components/ui/states";

const CATEGORY_LABEL: Record<CostCategory, string> = {
  AUTO_REPLY: "Auto-replies",
  STAFF_REPLY: "Team replies",
  FOLLOW_UP: "Scheduled follow-ups",
  BROADCAST: "Broadcasts",
  TEMPLATE: "Template messages",
};

function shiftMonth(month: string, by: number): string {
  const [y, m] = month.split("-").map(Number);
  return currentMonth(new Date(y, m - 1 + by, 1));
}

function monthLabel(month: string): string {
  const [y, m] = month.split("-").map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString(undefined, { month: "long", year: "numeric" });
}

/** Billing (PRD v4): Owner and Manager see spend; only the Owner sets the monthly limit. */
export function BillingView() {
  const { role } = useWorkspace();
  const [month, setMonth] = useState(() => currentMonth());
  const billing = useBilling(month);
  const [editing, setEditing] = useState(false);
  const isCurrent = month === currentMonth();
  const b = billing.data;
  const used = b && b.limitMinor ? Math.min(100, Math.round((b.spentMinor / b.limitMinor) * 100)) : null;
  const maxDaily = b ? Math.max(1, ...b.daily.map((d) => d.costMinor)) : 1;

  return (
    <div className="reveal-children mx-auto max-w-4xl space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="space-y-1">
          <h1 className="font-display text-2xl font-medium tracking-tight md:text-[1.75rem]">Billing</h1>
          <p className="text-sm text-ink-muted">What WhatsApp messages cost this business. Replies inside a customer&apos;s 24-hour window are free.</p>
        </div>
        <div className="flex items-center gap-1">
          <Button variant="ghost" size="sm" aria-label="Previous month" icon={<ChevronLeft className="size-4" aria-hidden />} onClick={() => setMonth((m) => shiftMonth(m, -1))} />
          <span className="min-w-36 text-center text-sm font-medium">{monthLabel(month)}</span>
          <Button variant="ghost" size="sm" aria-label="Next month" disabled={isCurrent} icon={<ChevronRight className="size-4" aria-hidden />} onClick={() => setMonth((m) => shiftMonth(m, 1))} />
        </div>
      </div>

      {billing.isPending ? (
        <Skeleton className="h-64 w-full rounded-card" />
      ) : billing.isError ? (
        <ErrorState title="Couldn't load billing" error={billing.error} onRetry={() => void billing.refetch()} />
      ) : b ? (
        <>
          <SectionCard
            title={isCurrent ? "Spent this month" : "Spent"}
            action={
              role === "OWNER" && isCurrent ? (
                <Button size="sm" icon={<Pencil className="size-4" aria-hidden />} onClick={() => setEditing(true)}>
                  {b.limitMinor ? "Change limit" : "Set a limit"}
                </Button>
              ) : undefined
            }
          >
            <p className="font-display text-3xl font-medium tabular-nums">
              {formatMoney(b.spentMinor, b.currency)}
              {b.limitMinor ? <span className="text-base text-ink-muted"> of {formatMoney(b.limitMinor, b.currency)} limit</span> : null}
            </p>
            {used !== null ? (
              <div className="space-y-1">
                <div className="h-2.5 overflow-hidden rounded-full bg-surface-3" role="progressbar" aria-valuenow={used} aria-valuemin={0} aria-valuemax={100} aria-label="Share of monthly limit used">
                  <div className={cn("h-full rounded-full", used >= 100 ? "bg-danger" : used >= 80 ? "bg-warning" : "bg-lime")} style={{ width: `${used}%` }} />
                </div>
                <p className="text-xs text-ink-muted">
                  {used}% used.{" "}
                  {b.limitAction === "BLOCK" ? "Broadcasts and follow-ups stop when the limit is reached; replies to customers keep working." : "You'll be warned when the limit is reached."}
                </p>
              </div>
            ) : (
              <p className="text-xs text-ink-muted">No monthly limit set.{role !== "OWNER" ? " Only the owner can set one." : ""}</p>
            )}
            {used !== null && used >= 80 ? (
              <p className="flex items-start gap-2 rounded-xl bg-warning-soft px-3 py-2 text-sm">
                <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
                {used >= 100 ? "The monthly limit has been reached." : "You've used most of this month's limit."}
              </p>
            ) : null}
          </SectionCard>

          <SectionCard title="By type of message" description="What each kind of message cost this month.">
            <CostBars rows={b.byCategory} prices={b.prices} currency={b.currency} />
          </SectionCard>

          <SectionCard title="Day by day">
            {b.daily.length ? (
              <div className="flex h-40 items-end gap-[3px]" role="img" aria-label={`Daily spend in ${monthLabel(month)}`}>
                {b.daily.map((d) => (
                  <div
                    key={d.date}
                    title={`${new Date(d.date).toLocaleDateString(undefined, { day: "numeric", month: "short" })}: ${formatMoney(d.costMinor, b.currency)}`}
                    className="min-w-0 flex-1 rounded-t-[3px] bg-lime/80 hover:bg-lime-strong"
                    style={{ height: `${Math.max(2, (d.costMinor / maxDaily) * 100)}%` }}
                  />
                ))}
              </div>
            ) : (
              <p className="text-sm text-ink-muted">
                No spend this month. Costs show here as auto-replies, follow-ups and broadcasts go out.
              </p>
            )}
          </SectionCard>
        </>
      ) : null}

      {editing && b ? <LimitModal current={b.limitMinor} currency={b.currency} onClose={() => setEditing(false)} /> : null}
    </div>
  );
}

function LimitModal({ current, currency, onClose }: { current: number | null; currency: string; onClose: () => void }) {
  const save = useSetSpendLimit();
  const [value, setValue] = useState(current ? String(current / 100) : "");
  const id = useId();
  const amount = Number(value.replace(/,/g, ""));
  const valid = value.trim() === "" || (Number.isFinite(amount) && amount > 0);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!valid) return;
    save.mutate(value.trim() === "" ? null : Math.round(amount * 100), { onSuccess: onClose });
  };

  return (
    <Modal
      open
      title="Monthly spending limit"
      description="Leave it empty for no limit."
      onClose={onClose}
      busy={save.isPending}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={save.isPending}>
            Cancel
          </Button>
          <Button variant="primary" type="submit" form="limit-form" loading={save.isPending} disabled={!valid}>
            Save limit
          </Button>
        </>
      }
    >
      <form id="limit-form" onSubmit={submit} noValidate>
        <Field id={id} label={`Limit (${currency})`} error={valid ? undefined : "Enter an amount above zero."}>
          <input id={id} inputMode="decimal" value={value} onChange={(e) => setValue(e.target.value)} placeholder="e.g. 100000" className={inputClass} />
        </Field>
        {save.error ? (
          <p role="alert" className="mt-3 text-sm text-danger-text">
            {describeError(save.error)}
          </p>
        ) : null}
      </form>
    </Modal>
  );
}

/** Depth of the 3D bars' top face and end cap, in px. */
const DEPTH = 6;

/**
 * Cost per message type as raised (3D) bars, longest = most spent. Each type
 * gets its own lines for the name, the amount and how it's priced, so big
 * amounts never squeeze into a column.
 */
function CostBars({
  rows,
  prices,
  currency,
}: {
  rows: { category: CostCategory; messages: number; costMinor: number }[];
  prices: { category: CostCategory; unitMinor: number; note: string }[];
  currency: string;
}) {
  const sorted = [...rows].sort((a, b) => b.costMinor - a.costMinor || b.messages - a.messages);
  const max = Math.max(1, ...rows.map((r) => r.costMinor));
  const total = rows.reduce((sum, r) => sum + r.costMinor, 0);

  return (
    <ul className="space-y-5">
      {sorted.map((row) => {
        const price = prices.find((p) => p.category === row.category);
        const pct = row.costMinor ? Math.max(3, (row.costMinor / max) * 100) : 0;
        const share = total ? Math.round((row.costMinor / total) * 100) : 0;
        const priceText = price ? (price.unitMinor ? `${formatMoney(price.unitMinor, currency)} each` : "Free") : null;
        return (
          <li key={row.category}>
            <div className="flex items-baseline justify-between gap-3">
              <p className="min-w-0 text-sm font-medium">{CATEGORY_LABEL[row.category]}</p>
              <p className="shrink-0 text-sm font-semibold tabular-nums">{formatMoney(row.costMinor, currency)}</p>
            </div>
            <Bar3D pct={pct} label={`${CATEGORY_LABEL[row.category]}: ${formatMoney(row.costMinor, currency)}${share ? `, ${share}% of spend` : ""}`} />
            <p className="mt-1.5 text-xs text-ink-muted">
              <span className="tabular-nums">{row.messages.toLocaleString()}</span> {row.messages === 1 ? "message" : "messages"}
              {priceText ? ` · ${priceText}` : ""}
              {share ? ` · ${share}% of spend` : ""}
            </p>
            {price?.note ? <p className="text-xs text-ink-subtle">{price.note}</p> : null}
          </li>
        );
      })}
    </ul>
  );
}

/** One raised bar on a raised track: a front face, a lighter top and a darker end, like a block seen from above-right. */
function Bar3D({ pct, label }: { pct: number; label: string }) {
  return (
    <div role="img" aria-label={label} className="relative mt-2" style={{ paddingTop: DEPTH, paddingRight: DEPTH }}>
      {/* Track: the full scale, so short bars still read against something. */}
      <Block widthPct={100} className="bg-surface-3" top="bg-line" side="bg-line-strong" />
      {pct ? (
        <div className="absolute inset-0" style={{ paddingTop: DEPTH, paddingRight: DEPTH }}>
          <Block
            widthPct={pct}
            className="bg-gradient-to-b from-lime to-lime-strong shadow-[0_6px_14px_-8px_rgb(74_106_0/0.6)] motion-safe:animate-[grow-x_700ms_cubic-bezier(0.2,0.8,0.2,1)_backwards] origin-left"
            top="bg-[color-mix(in_oklab,var(--color-lime)_70%,white)]"
            side="bg-[color-mix(in_oklab,var(--color-lime-strong)_70%,black)]"
          />
        </div>
      ) : null}
    </div>
  );
}

function Block({ widthPct, className, top, side }: { widthPct: number; className: string; top: string; side: string }) {
  return (
    <div className={cn("relative h-4 rounded-l-[3px]", className)} style={{ width: `${widthPct}%` }}>
      <span aria-hidden className={cn("absolute inset-x-0 origin-bottom-left -skew-x-[45deg]", top)} style={{ top: -DEPTH, height: DEPTH }} />
      <span aria-hidden className={cn("absolute top-0 h-full origin-top-left -skew-y-[45deg]", side)} style={{ right: -DEPTH, width: DEPTH }} />
    </div>
  );
}
