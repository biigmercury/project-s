import type { LeadListItem, LeadStatus } from "@/lib/api/types";
import { getCardTone } from "@/lib/domain/card-tone";
import { isOutcomeStatus, LEAD_STATUSES, LEAD_STATUS_SHORT_LABEL } from "@/lib/domain/lead-status";

export type InsightsRange = "7d" | "30d" | "90d" | "all";

export const RANGE_LABEL: Record<InsightsRange, string> = {
  "7d": "Last 7 days",
  "30d": "Last 30 days",
  "90d": "Last 90 days",
  all: "All time",
};

const RANGE_DAYS: Record<Exclude<InsightsRange, "all">, number> = { "7d": 7, "30d": 30, "90d": 90 };
const DAY_MS = 24 * 60 * 60 * 1000;

export interface Bucket {
  /** Short axis label, e.g. "28 Nov" or "w/c 23 Nov". */
  label: string;
  /** Full label for tooltips and the table. */
  title: string;
  start: number;
  value: number;
}

export interface Insights {
  newLeads: number;
  /** Same-length window just before this one; null for "all time". */
  previousNewLeads: number | null;
  converted: number;
  /** Converted ÷ new leads in the window (0–1); null when there are no leads. */
  conversionRate: number | null;
  needsPersonNow: number;
  oldestWaitingSince: string | null;
  overdueFollowUps: number;
  newLeadsOverTime: Bucket[];
  byStage: { status: LeadStatus; label: string; value: number }[];
  /** Open (non-outcome) conversations right now, by who is replying. */
  openConversations: { key: "ai" | "person" | "waiting"; label: string; value: number }[];
  byOwner: { id: string | null; label: string; value: number }[];
}

function startOfDay(t: number): number {
  const d = new Date(t);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

const dayLabel = new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short" });
const dayTitle = new Intl.DateTimeFormat(undefined, { weekday: "short", day: "numeric", month: "short" });

/** Window start (inclusive, local midnight) for a range; "all" starts at the first lead. */
export function rangeStart(range: InsightsRange, items: LeadListItem[], now: Date): number {
  const today = startOfDay(now.getTime());
  if (range !== "all") return today - (RANGE_DAYS[range] - 1) * DAY_MS;
  const first = Math.min(...items.map((i) => new Date(i.lead.createdAt).getTime()), now.getTime());
  return startOfDay(first);
}

/**
 * Dashboard numbers built in the browser from the lead list.
 * ASSUMPTION I1 (docs/api-contract.md): fine for an MVP-sized workspace; a
 * GET /insights endpoint should replace it as volumes grow.
 */
export function computeInsights(items: LeadListItem[], range: InsightsRange, now: Date = new Date()): Insights {
  const nowMs = now.getTime();
  const start = rangeStart(range, items, now);
  const created = (i: LeadListItem) => new Date(i.lead.createdAt).getTime();
  const inRange = items.filter((i) => created(i) >= start && created(i) <= nowMs);

  let previousNewLeads: number | null = null;
  if (range !== "all") {
    const length = RANGE_DAYS[range] * DAY_MS;
    previousNewLeads = items.filter((i) => created(i) >= start - length && created(i) < start).length;
  }

  const converted = inRange.filter((i) => i.lead.status === "CONVERTED").length;

  // Daily buckets up to 30 days; weekly beyond that (at most 52 bars).
  const days = Math.round((startOfDay(nowMs) - start) / DAY_MS) + 1;
  const step = days > 31 ? 7 : 1;
  const bucketCount = Math.min(Math.ceil(days / step), 52);
  const firstBucket = startOfDay(nowMs) - (bucketCount * step - 1) * DAY_MS;
  const buckets: Bucket[] = Array.from({ length: bucketCount }, (_, b) => {
    const bStart = firstBucket + b * step * DAY_MS;
    const date = new Date(bStart);
    return {
      start: bStart,
      label: step === 1 ? dayLabel.format(date) : `w/c ${dayLabel.format(date)}`,
      title: step === 1 ? dayTitle.format(date) : `Week of ${dayTitle.format(date)}`,
      value: 0,
    };
  });
  for (const item of items) {
    const t = created(item);
    if (t < firstBucket || t > nowMs) continue;
    const index = Math.floor((startOfDay(t) - firstBucket) / (step * DAY_MS));
    if (buckets[index]) buckets[index].value += 1;
  }

  const byStage = LEAD_STATUSES.map((status) => ({
    status,
    label: LEAD_STATUS_SHORT_LABEL[status],
    value: inRange.filter((i) => i.lead.status === status).length,
  }));

  // "Now" numbers use every lead, not just this window.
  const open = items.filter((i) => !isOutcomeStatus(i.lead.status));
  let ai = 0;
  let person = 0;
  let waiting = 0;
  let oldestWaitingSince: string | null = null;
  for (const item of items) {
    const tone = getCardTone(item.lead, item.conversation);
    if (tone === "needs_human") {
      waiting += 1;
      const at = item.conversation?.pausedAt ?? null;
      if (at && (!oldestWaitingSince || at < oldestWaitingSince)) oldestWaitingSince = at;
    } else if (!isOutcomeStatus(item.lead.status)) {
      if (tone === "human_active") person += 1;
      else ai += 1;
    }
  }

  const overdueFollowUps = open.filter(
    (i) => i.lead.followUpDueAt && new Date(i.lead.followUpDueAt).getTime() < nowMs,
  ).length;

  const owners = new Map<string | null, { label: string; value: number }>();
  for (const item of inRange) {
    const key = item.lead.assignedUser?.id ?? null;
    const entry = owners.get(key) ?? { label: item.lead.assignedUser?.name ?? "Unassigned", value: 0 };
    entry.value += 1;
    owners.set(key, entry);
  }
  const byOwner = [...owners.entries()]
    .map(([id, entry]) => ({ id, ...entry }))
    // Most leads first; "Unassigned" always last.
    .sort((a, b) => (a.id === null ? 1 : b.id === null ? -1 : b.value - a.value || a.label.localeCompare(b.label)));

  return {
    newLeads: inRange.length,
    previousNewLeads,
    converted,
    conversionRate: inRange.length ? converted / inRange.length : null,
    needsPersonNow: waiting,
    oldestWaitingSince,
    overdueFollowUps,
    newLeadsOverTime: buckets,
    byStage,
    openConversations: [
      { key: "waiting", label: "Needs a person", value: waiting },
      { key: "person", label: "Person handling", value: person },
      { key: "ai", label: "AI replying", value: ai },
    ],
    byOwner,
  };
}
