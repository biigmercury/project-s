"use client";

import { useState } from "react";
import { cn } from "@/lib/cn";

interface Column {
  label: string;
  title: string;
  value: number;
}

/** Clean integer ticks: 0, middle, top (top >= max). */
function ticksFor(max: number): number[] {
  if (max <= 2) return [0, 1, 2];
  const top = max <= 4 ? 4 : Math.ceil(max / 4) * 4;
  return [0, top / 2, top];
}

/**
 * Single-series column chart (one colour: --color-chart). Each column is its
 * own focusable hit target spanning the full plot height; hover or focus shows
 * the value. The tallest column is labelled on its cap; the rest live in the
 * tooltip and the table view.
 */
export function ColumnChart({
  data,
  describe,
}: {
  data: Column[];
  /** e.g. (n) => "3 new leads" */
  describe: (value: number) => string;
}) {
  const [active, setActive] = useState<number | null>(null);
  const max = Math.max(0, ...data.map((d) => d.value));
  const ticks = ticksFor(max);
  const top = ticks[ticks.length - 1]!;
  const peak = data.findIndex((d) => d.value === max && max > 0);
  // At most ~7 axis labels, always including the first and last.
  const every = Math.max(1, Math.ceil(data.length / 7));
  const showLabel = (i: number) => i === data.length - 1 || (i % every === 0 && data.length - 1 - i >= every / 2);

  return (
    <div className="flex gap-2">
      {/* Y axis */}
      <div aria-hidden className="relative h-44 w-6 shrink-0 text-right text-[11px] text-ink-subtle tabular-nums">
        {ticks.map((t) => (
          <span key={t} className="absolute right-0 -translate-y-1/2" style={{ top: `${100 - (t / top) * 100}%` }}>
            {t}
          </span>
        ))}
      </div>

      <div className="min-w-0 flex-1">
        <div className="relative h-44" onPointerLeave={() => setActive(null)}>
          {/* Hairline grid, solid and recessive */}
          {ticks.map((t) => (
            <span
              key={t}
              aria-hidden
              className="absolute inset-x-0 h-px bg-line"
              style={{ top: `${100 - (t / top) * 100}%` }}
            />
          ))}

          <ol className="absolute inset-0 flex items-stretch">
            {data.map((d, i) => {
              const height = top ? (d.value / top) * 100 : 0;
              return (
                <li key={d.title} className="relative flex flex-1 justify-center">
                  <button
                    type="button"
                    aria-label={`${d.title}: ${describe(d.value)}`}
                    onPointerEnter={() => setActive(i)}
                    onFocus={() => setActive(i)}
                    onBlur={() => setActive(null)}
                    className="group/col relative flex h-full w-full items-end justify-center rounded-md outline-offset-0"
                  >
                    {d.value > 0 ? (
                      <span
                        aria-hidden
                        className={cn(
                          // <= 24px wide, 4px rounded data-end, square at the baseline.
                          "relative w-[60%] max-w-6 min-w-1 rounded-t-[4px] bg-chart transition-[filter]",
                          active === i && "brightness-125",
                        )}
                        style={{ height: `${height}%` }}
                      >
                        {i === peak ? (
                          <span className="absolute -top-5 left-1/2 -translate-x-1/2 text-[11px] font-medium text-ink tabular-nums">
                            {d.value}
                          </span>
                        ) : null}
                      </span>
                    ) : null}
                  </button>
                </li>
              );
            })}
          </ol>

          {active !== null && data[active] ? (
            <div
              role="status"
              className="pointer-events-none absolute -top-2 z-10 -translate-x-1/2 -translate-y-full rounded-xl border border-line bg-surface px-3 py-2 text-left whitespace-nowrap shadow-lg"
              style={{ left: `${((active + 0.5) / data.length) * 100}%` }}
            >
              <p className="text-sm font-medium tabular-nums">{describe(data[active].value)}</p>
              <p className="text-xs text-ink-muted">{data[active].title}</p>
            </div>
          ) : null}
        </div>

        {/* X axis */}
        <ol aria-hidden className="mt-2 flex text-[11px] text-ink-subtle">
          {data.map((d, i) => (
            <li key={d.title} className="relative flex-1">
              {showLabel(i) ? (
                <span className="absolute left-1/2 -translate-x-1/2 whitespace-nowrap">{d.label}</span>
              ) : null}
            </li>
          ))}
        </ol>
        <div className="h-4" />
      </div>
    </div>
  );
}
