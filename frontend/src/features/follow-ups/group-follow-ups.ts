import type { LeadListItem } from "@/lib/api/types";

export type FollowUpGroupKey = "overdue" | "today" | "tomorrow" | "week" | "later";

export interface FollowUpGroup {
  key: FollowUpGroupKey;
  label: string;
  items: LeadListItem[];
}

const LABEL: Record<FollowUpGroupKey, string> = {
  overdue: "Overdue",
  today: "Today",
  tomorrow: "Tomorrow",
  week: "Next 7 days",
  later: "Later",
};

const ORDER: FollowUpGroupKey[] = ["overdue", "today", "tomorrow", "week", "later"];

function startOfDay(date: Date): number {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}

const DAY_MS = 24 * 60 * 60 * 1000;

/** Which bucket a due date falls in, using the viewer's local calendar days. */
export function followUpGroupKey(dueAt: string, now: Date = new Date()): FollowUpGroupKey {
  const due = new Date(dueAt);
  if (due.getTime() < now.getTime()) return "overdue";
  const days = Math.round((startOfDay(due) - startOfDay(now)) / DAY_MS);
  if (days <= 0) return "today";
  if (days === 1) return "tomorrow";
  if (days <= 7) return "week";
  return "later";
}

/**
 * Splits the queue (already sorted soonest first by the API) into day groups,
 * keeping that order inside each group. Empty groups are dropped.
 */
export function groupFollowUps(items: LeadListItem[], now: Date = new Date()): FollowUpGroup[] {
  const buckets = new Map<FollowUpGroupKey, LeadListItem[]>();
  for (const item of items) {
    if (!item.lead.followUpDueAt) continue;
    const key = followUpGroupKey(item.lead.followUpDueAt, now);
    buckets.set(key, [...(buckets.get(key) ?? []), item]);
  }
  return ORDER.filter((key) => buckets.has(key)).map((key) => ({
    key,
    label: LABEL[key],
    items: buckets.get(key)!,
  }));
}
