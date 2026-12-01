import { cn } from "@/lib/cn";

interface Row {
  key: string;
  label: string;
  value: number;
}

/**
 * Meter list: a name, a bar and a figure per row, bars on one baseline so they
 * compare exactly. One colour (--color-chart) on a lighter track of the same
 * ramp. Every value is printed, so nothing hides behind hover.
 */
export function BarList({ rows, showShare = false }: { rows: Row[]; showShare?: boolean }) {
  const max = Math.max(0, ...rows.map((r) => r.value));
  const total = rows.reduce((sum, r) => sum + r.value, 0);
  return (
    <ul className="space-y-3">
      {rows.map((row) => {
        const width = max ? (row.value / max) * 100 : 0;
        return (
          <li key={row.key} className="grid grid-cols-[minmax(6rem,9rem)_1fr_auto] items-center gap-3 text-[13px]">
            <span className="truncate text-ink-muted">{row.label}</span>
            <span aria-hidden className="h-2.5 overflow-hidden rounded-[4px] bg-chart-track">
              <span
                className={cn("block h-full rounded-r-[4px] bg-chart", row.value === 0 && "hidden")}
                style={{ width: `${width}%` }}
              />
            </span>
            <span className="min-w-12 text-right font-medium tabular-nums">
              {row.value}
              {showShare && total ? (
                <span className="ml-1.5 text-xs font-normal text-ink-subtle">{Math.round((row.value / total) * 100)}%</span>
              ) : null}
            </span>
          </li>
        );
      })}
    </ul>
  );
}
