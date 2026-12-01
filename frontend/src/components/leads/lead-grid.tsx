"use client";

import { useMemo, type ReactNode } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import type { LeadListItem } from "@/lib/api/types";
import { CARD_TONE_PRIORITY, getCardTone, type CardTone } from "@/lib/domain/card-tone";
import { cn } from "@/lib/cn";
import { useOverflowFade } from "@/lib/use-overflow-fade";
import { Skeleton } from "@/components/ui/skeleton";
import { LeadCard } from "./lead-card";
import { TONE_ICON, TONE_TITLE } from "./tone-label";

const ROW_ORDER = (Object.keys(CARD_TONE_PRIORITY) as CardTone[]).sort(
  (a, b) => CARD_TONE_PRIORITY[a] - CARD_TONE_PRIORITY[b],
);

const ROW_ICON_CLASS: Record<CardTone, string> = {
  needs_human: "bg-danger text-on-danger",
  human_active: "bg-ink text-canvas",
  ongoing: "bg-lime-soft text-lime-text",
  won: "bg-lime text-on-lime",
  closed: "bg-surface-3 text-ink-subtle",
};

/** Card width in a row: about 1.15 cards on a phone, so the next one peeks in. */
const CARD_WIDTH = "w-[78vw] max-w-[19rem] sm:w-[19rem]";

/**
 * Leads grouped into one row per conversation state, most urgent first.
 * Each row scrolls sideways (swipe on phones, arrows or trackpad on desktop).
 * Rows are built from the leads loaded so far; empty rows are left out.
 */
export function LeadRows({ items, currentUserId }: { items: LeadListItem[]; currentUserId: string }) {
  const rows = useMemo(() => {
    const byTone = new Map<CardTone, LeadListItem[]>();
    for (const item of items) {
      const tone = getCardTone(item.lead, item.conversation);
      byTone.set(tone, [...(byTone.get(tone) ?? []), item]);
    }
    return ROW_ORDER.filter((tone) => byTone.has(tone)).map((tone) => ({ tone, items: byTone.get(tone)! }));
  }, [items]);

  return (
    <div className="space-y-7">
      {rows.map((row) => (
        <LeadRow key={row.tone} tone={row.tone} count={row.items.length}>
          {row.items.map((item) => (
            <li key={item.lead.id} className={cn(CARD_WIDTH, "shrink-0 snap-start")}>
              <LeadCard item={item} currentUserId={currentUserId} />
            </li>
          ))}
        </LeadRow>
      ))}
    </div>
  );
}

function LeadRow({ tone, count, children }: { tone: CardTone; count: number; children: ReactNode }) {
  const { ref, style, edges } = useOverflowFade<HTMLUListElement>();
  const Icon = TONE_ICON[tone];
  const headingId = `row-${tone}`;

  function scroll(direction: 1 | -1) {
    const el = ref.current;
    if (el) el.scrollBy({ left: direction * el.clientWidth * 0.85, behavior: "smooth" });
  }

  return (
    <section aria-labelledby={headingId} className="space-y-3">
      <div className="flex items-center gap-3">
        <h2 id={headingId} className="flex items-center gap-2 text-sm font-medium">
          <span aria-hidden className={cn("flex size-6 items-center justify-center rounded-full", ROW_ICON_CLASS[tone])}>
            <Icon className="size-3.5" />
          </span>
          {TONE_TITLE[tone]}
          <span className="rounded-full bg-surface-3 px-2 py-0.5 text-xs text-ink-muted tabular-nums">{count}</span>
        </h2>
        {edges.start || edges.end ? (
          <div className="ml-auto hidden gap-1 md:flex">
            <RowButton label={`Scroll ${TONE_TITLE[tone]} back`} disabled={!edges.start} onClick={() => scroll(-1)}>
              <ChevronLeft className="size-4" aria-hidden />
            </RowButton>
            <RowButton label={`Scroll ${TONE_TITLE[tone]} forward`} disabled={!edges.end} onClick={() => scroll(1)}>
              <ChevronRight className="size-4" aria-hidden />
            </RowButton>
          </div>
        ) : null}
      </div>
      {/* Phones: the row bleeds to the screen edges so cards swipe in from the side. */}
      <ul
        ref={ref}
        style={style}
        className="scrollbar-none -mx-4 flex snap-x snap-mandatory scroll-px-4 gap-3 overflow-x-auto px-4 pt-0.5 pb-3 md:mx-0 md:scroll-px-0 md:px-0"
      >
        {children}
      </ul>
    </section>
  );
}

function RowButton({
  label,
  disabled,
  onClick,
  children,
}: {
  label: string;
  disabled: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className="glass flex size-8 items-center justify-center rounded-full text-ink transition-opacity hover:bg-lime hover:text-on-lime disabled:pointer-events-none disabled:opacity-35"
    >
      {children}
    </button>
  );
}

export function LeadRowsSkeleton() {
  return (
    <div role="status" aria-live="polite" className="space-y-7">
      <span className="sr-only">Loading leads…</span>
      {[0, 1].map((row) => (
        <div key={row} className="space-y-3" aria-hidden>
          <Skeleton className="h-5 w-40" />
          <div className="-mx-4 flex gap-3 overflow-hidden px-4 md:mx-0 md:px-0">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className={cn(CARD_WIDTH, "relative h-52 shrink-0")}>
                <span className="card-notch skeleton absolute inset-0 rounded-card" />
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
