import type { FollowUpItem, FollowUpState } from "@/lib/api/types";

export type FollowUpGroupKey = "overdue" | "today" | "tomorrow" | "later";

export interface FollowUpGroup {
  key: FollowUpGroupKey;
  label: string;
  items: FollowUpItem[];
}

const GROUP_OF: Record<FollowUpState, FollowUpGroupKey> = {
  OVERDUE: "overdue",
  DUE_TODAY: "today",
  DUE_TOMORROW: "tomorrow",
  DUE_LATER: "later",
  NONE: "later",
};

const LABEL: Record<FollowUpGroupKey, string> = {
  overdue: "Overdue",
  today: "Today",
  tomorrow: "Tomorrow",
  later: "Later",
};

const ORDER: FollowUpGroupKey[] = ["overdue", "today", "tomorrow", "later"];

/**
 * Splits the queue (already sorted soonest first by the API) into day groups
 * using the server's `followUpState`, so the dashboard and backend agree on
 * what "overdue" means (the due day has passed). Empty groups are dropped.
 */
export function groupFollowUps(items: FollowUpItem[]): FollowUpGroup[] {
  const buckets = new Map<FollowUpGroupKey, FollowUpItem[]>();
  for (const item of items) {
    const key = GROUP_OF[item.followUpState];
    buckets.set(key, [...(buckets.get(key) ?? []), item]);
  }
  return ORDER.filter((key) => buckets.has(key)).map((key) => ({ key, label: LABEL[key], items: buckets.get(key)! }));
}
