"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { ChartColumnBig, Lock, TrendingDown, TrendingUp } from "lucide-react";
import { cn } from "@/lib/cn";
import { useWorkspace } from "@/lib/session/session-context";
import { RANGE_LABEL, type Insights, type InsightsRange } from "@/features/insights/compute-insights";
import { MAX_INSIGHTS_LEADS, useInsights } from "@/features/insights/use-insights";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState, ErrorState } from "@/components/ui/states";
import { WaitingFor } from "@/components/leads/waiting-for";
import { BarList } from "@/components/insights/bar-list";
import { ChartCard, DataTable, StatTile } from "@/components/insights/chart-parts";
import { ColumnChart } from "@/components/insights/column-chart";

const RANGES: InsightsRange[] = ["7d", "30d", "90d", "all"];

function parseRange(value: string | null): InsightsRange {
  return value === "30d" || value === "90d" || value === "all" ? value : "7d";
}

const plural = (n: number, one: string, many: string) => `${n.toLocaleString()} ${n === 1 ? one : many}`;

/** Owner view of how leads are doing: headline numbers, then the breakdowns. */
export function InsightsView() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const range = parseRange(searchParams.get("range"));
  const { can } = useWorkspace();
  const allowed = can("insights:view");
  const query = useInsights(range);

  if (!allowed) {
    return (
      <div className="mx-auto max-w-lg pt-10">
        <EmptyState
          icon={Lock}
          title="Insights are for owners"
          description="Ask a business owner if you need these numbers."
        />
      </div>
    );
  }

  function setRange(next: InsightsRange) {
    router.replace(next === "7d" ? pathname : `${pathname}?range=${next}`, { scroll: false });
  }

  const data = query.data?.insights;

  return (
    <div className="mx-auto max-w-[1600px] space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="space-y-1">
          <h1 className="font-display text-2xl font-medium tracking-tight md:text-[1.75rem]">Insights</h1>
          <p className="text-sm text-ink-muted">How your WhatsApp leads are doing.</p>
        </div>
        {query.isFetching && !query.isPending ? (
          <span role="status" className="text-xs text-ink-subtle">
            Updating…
          </span>
        ) : null}
      </div>

      {/* One filter row above everything it scopes. */}
      <div role="group" aria-label="Date range" className="glass-dark flex w-fit max-w-full gap-1 overflow-x-auto rounded-full p-1">
        {RANGES.map((value) => (
          <button
            key={value}
            type="button"
            aria-pressed={range === value}
            onClick={() => setRange(value)}
            className={cn(
              "h-9 shrink-0 rounded-full px-4 text-sm font-medium transition-colors",
              range === value ? "bg-ink text-canvas shadow-sm" : "text-ink-muted hover:text-ink",
            )}
          >
            {RANGE_LABEL[value]}
          </button>
        ))}
      </div>

      {query.isPending ? (
        <InsightsSkeleton />
      ) : query.isError && !data ? (
        <ErrorState
          title="Couldn't load insights"
          error={query.error}
          onRetry={() => void query.refetch()}
          retrying={query.isRefetching}
        />
      ) : data ? (
        // A range change keeps the previous numbers on screen (dimmed) until the new ones arrive.
        <div className={cn("space-y-6 transition-opacity", query.isPlaceholderData && "opacity-60")}>
          {query.data?.partial ? (
            <p role="status" className="rounded-xl bg-warning-soft px-4 py-2 text-sm text-warning">
              Based on the first {MAX_INSIGHTS_LEADS.toLocaleString()} leads. Numbers for larger workspaces need the
              backend summary (coming).
            </p>
          ) : null}
          <InsightsBody data={data} range={range} />
        </div>
      ) : null}
    </div>
  );
}

function InsightsBody({ data, range }: { data: Insights; range: InsightsRange }) {
  const rangeLabel = RANGE_LABEL[range].toLowerCase();
  const delta = data.previousNewLeads === null ? null : data.newLeads - data.previousNewLeads;

  if (data.newLeads === 0 && data.needsPersonNow === 0 && data.overdueFollowUps === 0 && range === "all") {
    return (
      <EmptyState
        icon={ChartColumnBig}
        title="No leads yet"
        description="Numbers appear here once customers start messaging your WhatsApp number."
      />
    );
  }

  return (
    <>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile
          label="New leads"
          value={data.newLeads.toLocaleString()}
          note={
            delta === null ? (
              "Since your first lead"
            ) : delta === 0 ? (
              "Same as the previous period"
            ) : (
              <span className={cn("inline-flex items-center gap-1", delta > 0 ? "text-lime-text" : "text-danger-text")}>
                {delta > 0 ? <TrendingUp className="size-3.5" aria-hidden /> : <TrendingDown className="size-3.5" aria-hidden />}
                {delta > 0 ? "+" : "−"}
                {Math.abs(delta)} vs the previous {range === "7d" ? "7" : range === "30d" ? "30" : "90"} days
              </span>
            )
          }
        />
        <StatTile
          label="Conversion rate"
          value={data.conversionRate === null ? "–" : `${Math.round(data.conversionRate * 100)}%`}
          note={
            data.conversionRate === null
              ? "No new leads in this period"
              : `${data.converted} of ${plural(data.newLeads, "new lead", "new leads")} converted`
          }
        />
        <StatTile
          label="Needs a person now"
          value={data.needsPersonNow.toLocaleString()}
          tone={data.needsPersonNow > 0 ? "alert" : "neutral"}
          note={
            data.oldestWaitingSince ? (
              <WaitingFor since={data.oldestWaitingSince} prefix="Longest wait" />
            ) : (
              "Nobody is waiting"
            )
          }
        />
        <StatTile
          label="Overdue follow-ups"
          value={data.overdueFollowUps.toLocaleString()}
          tone={data.overdueFollowUps > 0 ? "alert" : "neutral"}
          note="Across the team"
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-5">
        <ChartCard
          className="lg:col-span-3"
          title="New leads"
          subtitle={`${RANGE_LABEL[range]}, by ${range === "7d" || range === "30d" ? "day" : "week"}`}
          table={
            <DataTable
              head={["Period", "New leads"]}
              rows={data.newLeadsOverTime.map((b) => [b.title, String(b.value)])}
            />
          }
        >
          <ColumnChart data={data.newLeadsOverTime} describe={(n) => plural(n, "new lead", "new leads")} />
        </ChartCard>

        <ChartCard
          className="lg:col-span-2"
          title="Leads by stage"
          subtitle={`Where leads from the ${rangeLabel} are now`}
          table={<DataTable head={["Stage", "Leads"]} rows={data.byStage.map((s) => [s.label, String(s.value)])} />}
        >
          <BarList rows={data.byStage.map((s) => ({ key: s.status, label: s.label, value: s.value }))} showShare />
        </ChartCard>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <ChartCard
          title="Open conversations"
          subtitle="Right now, by who is replying"
          table={
            <DataTable
              head={["Who is replying", "Conversations"]}
              rows={data.openConversations.map((o) => [o.label, String(o.value)])}
            />
          }
        >
          <BarList rows={data.openConversations} showShare />
        </ChartCard>

        <ChartCard
          title="Leads by owner"
          subtitle={`Leads from the ${rangeLabel}`}
          table={<DataTable head={["Owner", "Leads"]} rows={data.byOwner.map((o) => [o.label, String(o.value)])} />}
        >
          {data.byOwner.length ? (
            <BarList rows={data.byOwner.map((o) => ({ key: o.id ?? "unassigned", label: o.label, value: o.value }))} />
          ) : (
            <p className="text-sm text-ink-muted">No leads in this period.</p>
          )}
        </ChartCard>
      </div>
    </>
  );
}

export function InsightsSkeleton() {
  return (
    <div role="status" className="space-y-6">
      <span className="sr-only">Loading insights…</span>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4" aria-hidden>
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-28 rounded-card" />
        ))}
      </div>
      <div className="grid gap-4 lg:grid-cols-5" aria-hidden>
        <Skeleton className="h-80 rounded-card lg:col-span-3" />
        <Skeleton className="h-80 rounded-card lg:col-span-2" />
      </div>
    </div>
  );
}
