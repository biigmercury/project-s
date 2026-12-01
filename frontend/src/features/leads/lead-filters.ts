import type { AssigneeFilter, LeadListQuery } from "@/lib/api/contract";
import type { LeadStatus } from "@/lib/api/types";
import { isLeadStatus } from "@/lib/domain/lead-status";

/**
 * Dashboard filters live in the URL so a filtered view can be refreshed,
 * bookmarked and shared with a teammate in the same workspace.
 *
 *   ?status=NEW,ENGAGED&assignee=me&attention=needs_human&date=7d&q=ngozi
 *   ?date=custom&from=2026-11-01&to=2026-11-27
 */

export type DatePreset = "any" | "today" | "7d" | "30d" | "custom";

export interface LeadFilters {
  statuses: LeadStatus[];
  assignee: AssigneeFilter | null;
  attention: "needs_human" | null;
  date: DatePreset;
  /** YYYY-MM-DD, only for `custom`. */
  from: string;
  /** YYYY-MM-DD, inclusive, only for `custom`. */
  to: string;
  q: string;
}

export const DEFAULT_FILTERS: LeadFilters = {
  statuses: [],
  assignee: null,
  attention: null,
  date: "any",
  from: "",
  to: "",
  q: "",
};

const DATE_PRESETS: readonly DatePreset[] = ["any", "today", "7d", "30d", "custom"];
const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

export function parseFilters(params: URLSearchParams): LeadFilters {
  const statuses = (params.get("status") ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(isLeadStatus);
  const date = params.get("date");
  const from = params.get("from") ?? "";
  const to = params.get("to") ?? "";
  return {
    statuses: [...new Set(statuses)],
    assignee: params.get("assignee") || null,
    attention: params.get("attention") === "needs_human" ? "needs_human" : null,
    date: DATE_PRESETS.includes(date as DatePreset) ? (date as DatePreset) : "any",
    from: ISO_DAY.test(from) ? from : "",
    to: ISO_DAY.test(to) ? to : "",
    q: (params.get("q") ?? "").slice(0, 100),
  };
}

export function serializeFilters(filters: LeadFilters): string {
  const params = new URLSearchParams();
  if (filters.statuses.length) params.set("status", filters.statuses.join(","));
  if (filters.assignee) params.set("assignee", filters.assignee);
  if (filters.attention) params.set("attention", filters.attention);
  if (filters.date !== "any") params.set("date", filters.date);
  if (filters.date === "custom") {
    if (filters.from) params.set("from", filters.from);
    if (filters.to) params.set("to", filters.to);
  }
  if (filters.q.trim()) params.set("q", filters.q.trim());
  return params.toString();
}

export function hasActiveFilters(filters: LeadFilters): boolean {
  return serializeFilters(filters) !== "";
}

/** Returns an error message when the custom range is invalid, otherwise null. */
export function validateDateRange(filters: LeadFilters): string | null {
  if (filters.date !== "custom") return null;
  if (filters.from && filters.to && filters.from > filters.to) {
    return "The start date must be on or before the end date.";
  }
  return null;
}

function localDayStart(year: number, monthIndex: number, day: number): Date {
  return new Date(year, monthIndex, day, 0, 0, 0, 0);
}

function parseIsoDay(value: string): Date {
  const [y, m, d] = value.split("-").map(Number);
  return localDayStart(y ?? 1970, (m ?? 1) - 1, d ?? 1);
}

/**
 * Converts URL filters to an API query. Date boundaries snap to local midnight,
 * so the query (and its cache key) stays stable throughout the day.
 */
export function toLeadListQuery(filters: LeadFilters, now: Date = new Date()): LeadListQuery {
  const query: LeadListQuery = {};
  if (filters.statuses.length) query.statuses = filters.statuses;
  if (filters.assignee) query.assignee = filters.assignee;
  if (filters.attention) query.attention = filters.attention;
  if (filters.q.trim()) query.search = filters.q.trim();

  const today = localDayStart(now.getFullYear(), now.getMonth(), now.getDate());
  const daysAgo = (n: number) =>
    localDayStart(today.getFullYear(), today.getMonth(), today.getDate() - n).toISOString();

  switch (filters.date) {
    case "today":
      query.activityFrom = today.toISOString();
      break;
    case "7d":
      query.activityFrom = daysAgo(6);
      break;
    case "30d":
      query.activityFrom = daysAgo(29);
      break;
    case "custom": {
      if (validateDateRange(filters)) break;
      if (filters.from) query.activityFrom = parseIsoDay(filters.from).toISOString();
      if (filters.to) {
        const end = parseIsoDay(filters.to);
        query.activityTo = localDayStart(end.getFullYear(), end.getMonth(), end.getDate() + 1).toISOString();
      }
      break;
    }
    case "any":
      break;
  }
  return query;
}
