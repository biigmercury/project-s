"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { ArrowUpRight, FlaskConical, MessageSquareDashed, Wifi, WifiOff } from "lucide-react";
import type { ConnectionStatus, LeadStatus, StatsPeriod } from "@/lib/api/types";
import { LEAD_STATUSES, LEAD_STATUS_SHORT_LABEL } from "@/lib/domain/lead-status";
import { formatFull, formatPhone, formatRelativeShort } from "@/lib/format";
import { cn } from "@/lib/cn";
import { useWorkspace } from "@/lib/session/session-context";
import { useStats, useUnmatched } from "@/features/stats/use-stats";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState, ErrorState } from "@/components/ui/states";
import { BarList } from "@/components/insights/bar-list";
import { ChartCard, DataTable, StatTile } from "@/components/insights/chart-parts";

const PERIODS: { value: StatsPeriod; label: string }[] = [
  { value: "today", label: "Today" },
  { value: "7d", label: "Last 7 days" },
  { value: "30d", label: "Last 30 days" },
];

const plural = (n: number, one: string, many: string) => `${n.toLocaleString()} ${n === 1 ? one : many}`;

function parsePeriod(value: string | null): StatsPeriod {
  return value === "today" || value === "30d" ? value : "7d";
}

const CONNECTION_LABEL: Record<ConnectionStatus, string> = {
  CONNECTED: "Connected",
  CONNECTING: "Connecting…",
  WAITING_QR: "Waiting for the QR code to be scanned",
  DISCONNECTED: "Not connected",
};

/** Basic summaries (FR-17) from GET /stats and GET /stats/unmatched. */
export function InsightsView() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const period = parsePeriod(searchParams.get("period"));
  const { can } = useWorkspace();
  const stats = useStats(period);
  const unmatched = useUnmatched();

  function setPeriod(next: StatsPeriod) {
    router.replace(next === "7d" ? pathname : `${pathname}?period=${next}`, { scroll: false });
  }

  const data = stats.data;
  const periodLabel = PERIODS.find((p) => p.value === period)!.label.toLowerCase();

  return (
    <div className="reveal-children mx-auto max-w-[1600px] space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="space-y-1">
          <h1 className="font-display text-2xl font-medium tracking-tight md:text-[1.75rem]">Insights</h1>
          <p className="text-sm text-ink-muted">How auto-replies and your team are handling WhatsApp inquiries.</p>
        </div>
        {stats.isFetching && !stats.isPending ? (
          <span role="status" className="text-xs text-ink-subtle">
            Updating…
          </span>
        ) : null}
      </div>

      {/* One filter row above everything it scopes. */}
      <div role="group" aria-label="Period" className="glass-dark flex w-fit max-w-full gap-1 overflow-x-auto rounded-full p-1">
        {PERIODS.map((option) => (
          <button
            key={option.value}
            type="button"
            aria-pressed={period === option.value}
            onClick={() => setPeriod(option.value)}
            className={cn(
              "h-9 shrink-0 rounded-full px-4 text-sm font-medium transition-colors",
              period === option.value ? "bg-ink text-canvas shadow-sm" : "text-ink-muted hover:text-ink",
            )}
          >
            {option.label}
          </button>
        ))}
      </div>

      {stats.isPending ? (
        <InsightsSkeleton />
      ) : stats.isError && !data ? (
        <ErrorState title="Couldn't load insights" error={stats.error} onRetry={() => void stats.refetch()} retrying={stats.isRefetching} />
      ) : data ? (
        // A period change keeps the previous numbers on screen (dimmed) until the new ones arrive.
        <div className={cn("space-y-6 transition-opacity", stats.isPlaceholderData && "opacity-60")}>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <StatTile label="New leads" value={data.leads.newInPeriod.toLocaleString()} note={`First messaged ${periodLabel === "today" ? "today" : `in the ${periodLabel}`}`} />
            <StatTile
              label="Customer messages"
              value={data.messages.inbound.toLocaleString()}
              note={`${plural(data.messages.staffSent, "reply", "replies")} from your team`}
            />
            <StatTile
              label="Auto-replies sent"
              value={data.messages.automatedSent.toLocaleString()}
              tone={data.messages.failed > 0 ? "alert" : "neutral"}
              note={data.messages.failed > 0 ? `${plural(data.messages.failed, "message", "messages")} failed to send` : "None failed"}
            />
            <StatTile
              label="Needs a person now"
              value={data.needsPerson.toLocaleString()}
              tone={data.needsPerson > 0 ? "alert" : "neutral"}
              note={data.needsPerson > 0 ? <Link href="/dashboard?attention=needs_human" className="underline underline-offset-2">Review them</Link> : "Nobody is waiting"}
            />
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <ChartCard
              title="Most-sent replies"
              subtitle={`Course replies sent ${periodLabel === "today" ? "today" : `in the ${periodLabel}`}`}
              table={<DataTable head={["Reply", "Times sent"]} rows={data.topReplies.map((r) => [r.title, String(r.count)])} />}
            >
              {data.topReplies.length ? (
                <BarList rows={data.topReplies.map((r) => ({ key: r.replyId ?? r.title, label: r.title.replace(/ Training( Course)?$/, ""), value: r.count }))} />
              ) : (
                <p className="text-sm text-ink-muted">No replies sent in this period.</p>
              )}
            </ChartCard>

            <ChartCard
              title="What auto-reply did"
              subtitle={periodLabel === "today" ? "Today" : `In the ${periodLabel}`}
              table={
                <DataTable
                  head={["Outcome", "Count"]}
                  rows={[
                    ["Course replies", String(data.automation.repliesSent)],
                    ["Welcome menus", String(data.automation.menusSent)],
                    ["Handed to a person", String(data.automation.handoffs)],
                    ["After-hours messages", String(data.automation.afterHours)],
                  ]}
                />
              }
            >
              <BarList
                showShare
                rows={[
                  { key: "replies", label: "Course replies", value: data.automation.repliesSent },
                  { key: "menus", label: "Welcome menus", value: data.automation.menusSent },
                  { key: "handoffs", label: "Handed to a person", value: data.automation.handoffs },
                  { key: "after", label: "After hours", value: data.automation.afterHours },
                ]}
              />
            </ChartCard>
          </div>

          <div className="grid gap-4 lg:grid-cols-5">
            <ChartCard
              className="lg:col-span-3"
              title="Leads by status"
              subtitle="All leads in this workspace, right now"
              table={<DataTable head={["Status", "Leads"]} rows={LEAD_STATUSES.map((s) => [LEAD_STATUS_SHORT_LABEL[s], String(data.leads.byStatus[s] ?? 0)])} />}
            >
              <BarList
                showShare
                rows={LEAD_STATUSES.map((s: LeadStatus) => ({ key: s, label: LEAD_STATUS_SHORT_LABEL[s], value: data.leads.byStatus[s] ?? 0 }))}
              />
            </ChartCard>

            <section className="flex flex-col gap-3 rounded-card border border-line bg-surface p-5 shadow-sm lg:col-span-2">
              <h2 className="text-[15px] font-medium">WhatsApp connection</h2>
              <p className="flex items-center gap-2 text-sm">
                {data.connection.status === "CONNECTED" ? (
                  <Wifi className="size-4 text-lime-text" aria-hidden />
                ) : (
                  <WifiOff className="size-4 text-danger-text" aria-hidden />
                )}
                <span className="font-medium">{CONNECTION_LABEL[data.connection.status]}</span>
              </p>
              {data.connection.phone ? <p className="text-sm text-ink-muted">Number: {formatPhone(data.connection.phone)}</p> : null}
              {data.connection.lastError ? (
                <p role="alert" className="rounded-xl bg-danger-soft px-3 py-2 text-xs text-danger-text">
                  Last error: {data.connection.lastError}
                </p>
              ) : null}
              {can("settings:view") ? (
                <Link href="/settings#whatsapp" className="mt-auto inline-flex min-h-9 items-center gap-1 self-start text-sm font-medium underline-offset-2 hover:underline">
                  Connection settings
                  <ArrowUpRight className="size-4" aria-hidden />
                </Link>
              ) : null}
            </section>
          </div>
        </div>
      ) : null}

      <UnmatchedList query={unmatched} canEditReplies={can("replies:edit")} />
    </div>
  );
}

/**
 * Customer messages no keyword caught (FR-17): opening one shows the chat;
 * "Test" pre-fills the reply tester so the owner can add the missing keyword.
 */
function UnmatchedList({
  query,
  canEditReplies,
}: {
  query: ReturnType<typeof useUnmatched>;
  canEditReplies: boolean;
}) {
  return (
    <section aria-labelledby="unmatched-heading" className="space-y-3 rounded-card border border-line bg-surface p-5 shadow-sm">
      <header>
        <h2 id="unmatched-heading" className="text-[15px] font-medium">
          Messages no keyword matched
        </h2>
        <p className="text-xs text-ink-muted">
          Newest first. Add the missing words as keywords in your reply library so these get the right reply next time.
        </p>
      </header>
      {query.isPending ? (
        <div className="space-y-2" aria-hidden>
          <Skeleton className="h-14 w-full rounded-2xl" />
          <Skeleton className="h-14 w-full rounded-2xl" />
        </div>
      ) : query.isError ? (
        <p role="alert" className="text-sm text-danger-text">
          Couldn&apos;t load unmatched messages.
        </p>
      ) : !query.data?.length ? (
        <EmptyState icon={MessageSquareDashed} title="Every message matched a keyword" description="Nothing to add right now." />
      ) : (
        <ul className="divide-y divide-line">
          {query.data.map((m) => (
            <li key={m.id} className="flex flex-wrap items-start gap-x-4 gap-y-2 py-3">
              <div className="min-w-[min(100%,14rem)] flex-1">
                <p className="text-sm break-words">&ldquo;{m.text}&rdquo;</p>
                <p className="text-xs text-ink-subtle">
                  {m.leadName ?? "Unknown customer"} ·{" "}
                  <time dateTime={m.receivedAt} title={formatFull(m.receivedAt)}>
                    {formatRelativeShort(m.receivedAt)}
                  </time>{" "}
                  ·{" "}
                  <span className={m.outcome === "HANDOFF" ? "text-danger-text" : undefined}>
                    {m.outcome === "HANDOFF" ? "Handed to a person" : "Welcome menu sent"}
                  </span>
                </p>
              </div>
              <div className="flex shrink-0 gap-2 text-sm">
                {canEditReplies ? (
                  <Link
                    href={`/replies?test=${encodeURIComponent(m.text)}`}
                    className="inline-flex h-8 items-center gap-1 rounded-full bg-lime px-3 text-xs font-medium text-on-lime hover:bg-lime-strong"
                  >
                    <FlaskConical className="size-3.5" aria-hidden />
                    Test &amp; add keyword
                  </Link>
                ) : null}
                <Link
                  href={`/conversations/${m.conversationId}`}
                  className="inline-flex h-8 items-center rounded-full bg-surface-3 px-3 text-xs font-medium hover:bg-line-strong"
                >
                  Open chat
                </Link>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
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
      <div className="grid gap-4 lg:grid-cols-2" aria-hidden>
        <Skeleton className="h-64 rounded-card" />
        <Skeleton className="h-64 rounded-card" />
      </div>
    </div>
  );
}
