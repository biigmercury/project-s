import type { AssigneeFilter, ConversationListQuery } from "@/lib/api/contract";
import type { LeadStatus, OptInStatus } from "@/lib/api/types";
import { isLeadStatus } from "@/lib/domain/lead-status";

/**
 * Dashboard filters live in the URL so a filtered view can be refreshed,
 * bookmarked and shared with a teammate in the same workspace. They map 1:1 to
 * GET /conversations (one status, owner, last-activity preset, search, state).
 *
 *   ?status=FOLLOW_UP&assignee=me&attention=needs_human&date=7d&q=ngozi&optIn=OPTED_IN&list=lst_1
 */

export type DatePreset = "any" | "today" | "7d" | "30d";

export interface LeadFilters {
  status: LeadStatus | null;
  assignee: AssigneeFilter | null;
  attention: "needs_human" | null;
  date: DatePreset;
  q: string;
  optIn: OptInStatus | null;
  listId: string | null;
}

export const DEFAULT_FILTERS: LeadFilters = {
  status: null,
  assignee: null,
  attention: null,
  date: "any",
  q: "",
  optIn: null,
  listId: null,
};

const OPT_IN_VALUES: readonly OptInStatus[] = ["OPTED_IN", "UNKNOWN", "OPTED_OUT"];

const DATE_PRESETS: readonly DatePreset[] = ["any", "today", "7d", "30d"];

export function parseFilters(params: URLSearchParams): LeadFilters {
  const status = params.get("status");
  const date = params.get("date");
  return {
    status: status && isLeadStatus(status) ? status : null,
    assignee: params.get("assignee") || null,
    attention: params.get("attention") === "needs_human" ? "needs_human" : null,
    date: DATE_PRESETS.includes(date as DatePreset) ? (date as DatePreset) : "any",
    q: (params.get("q") ?? "").slice(0, 100),
    optIn: OPT_IN_VALUES.includes(params.get("optIn") as OptInStatus) ? (params.get("optIn") as OptInStatus) : null,
    listId: params.get("list") || null,
  };
}

export function serializeFilters(filters: LeadFilters): string {
  const params = new URLSearchParams();
  if (filters.status) params.set("status", filters.status);
  if (filters.assignee) params.set("assignee", filters.assignee);
  if (filters.attention) params.set("attention", filters.attention);
  if (filters.date !== "any") params.set("date", filters.date);
  if (filters.q.trim()) params.set("q", filters.q.trim());
  if (filters.optIn) params.set("optIn", filters.optIn);
  if (filters.listId) params.set("list", filters.listId);
  return params.toString();
}

export function hasActiveFilters(filters: LeadFilters): boolean {
  return serializeFilters(filters) !== "";
}

/** URL filters → GET /conversations query. */
export function toConversationQuery(filters: LeadFilters): Omit<ConversationListQuery, "cursor" | "limit"> {
  const query: Omit<ConversationListQuery, "cursor" | "limit"> = {};
  if (filters.status) query.status = filters.status;
  if (filters.assignee) query.assignee = filters.assignee;
  if (filters.attention) query.state = "NEEDS_PERSON";
  if (filters.date !== "any") query.since = filters.date;
  if (filters.q.trim()) query.search = filters.q.trim();
  if (filters.optIn) query.optIn = filters.optIn;
  if (filters.listId) query.listId = filters.listId;
  return query;
}
