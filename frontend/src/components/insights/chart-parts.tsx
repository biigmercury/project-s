import type { ReactNode } from "react";
import { cn } from "@/lib/cn";
import { CountUp } from "@/components/ui/motion";

/** Card that holds one chart: title, optional subtitle, the chart, and its table view. */
export function ChartCard({
  title,
  subtitle,
  children,
  table,
  className,
}: {
  title: string;
  subtitle?: string;
  children: ReactNode;
  /** The same numbers as a table (the accessible twin of the chart). */
  table: ReactNode;
  className?: string;
}) {
  return (
    <section className={cn("flex flex-col gap-4 rounded-card border border-line bg-surface p-5 shadow-sm", className)}>
      <header>
        <h2 className="text-[15px] font-medium">{title}</h2>
        {subtitle ? <p className="text-xs text-ink-muted">{subtitle}</p> : null}
      </header>
      <div className="flex-1">{children}</div>
      <details className="group text-sm">
        <summary className="cursor-pointer text-xs font-medium text-ink-muted select-none hover:text-ink">
          Show as table
        </summary>
        <div className="scrollbar-thin mt-3 overflow-x-auto">{table}</div>
      </details>
    </section>
  );
}

export function DataTable({ head, rows }: { head: [string, string]; rows: [string, string][] }) {
  return (
    <table className="w-full text-left text-[13px]">
      <thead className="text-xs text-ink-muted">
        <tr className="border-b border-line">
          <th scope="col" className="py-1.5 pr-4 font-medium">{head[0]}</th>
          <th scope="col" className="py-1.5 text-right font-medium">{head[1]}</th>
        </tr>
      </thead>
      <tbody>
        {rows.map(([label, value]) => (
          <tr key={label} className="border-b border-line last:border-0">
            <th scope="row" className="py-1.5 pr-4 font-normal">{label}</th>
            <td className="py-1.5 text-right tabular-nums">{value}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/**
 * Counts up the number at the start of a value ("1,240", "42%", "3.5m");
 * anything else ("—", "n/a") shows as is.
 */
function CountUpText({ value }: { value: string }) {
  const match = /^(\d[\d,]*)(\.\d+)?(.*)$/.exec(value);
  if (!match) return <>{value}</>;
  const decimals = match[2] ? match[2].length - 1 : 0;
  const target = Number(`${match[1].replace(/,/g, "")}${match[2] ?? ""}`);
  const rest = match[3];
  return (
    <CountUp
      value={target}
      format={(n) => `${n.toLocaleString(undefined, { minimumFractionDigits: decimals, maximumFractionDigits: decimals })}${rest}`}
    />
  );
}

/** One headline number: label, value, and an optional note or change. */
export function StatTile({
  label,
  value,
  note,
  tone = "neutral",
}: {
  label: string;
  value: string;
  note?: ReactNode;
  tone?: "neutral" | "alert";
}) {
  return (
    <div className="glass flex flex-col gap-1 rounded-card p-4">
      <p className="flex items-center gap-1.5 text-xs text-ink-muted">
        {tone === "alert" ? <span aria-hidden className="size-1.5 rounded-full bg-danger" /> : null}
        {label}
      </p>
      {/* Proportional figures at display size (tabular only in columns). */}
      <p className={cn("text-[1.75rem] leading-tight font-medium tracking-tight", tone === "alert" && "text-danger-text")}>
        <CountUpText value={value} />
      </p>
      {note ? <p className="text-xs text-ink-muted">{note}</p> : null}
    </div>
  );
}
