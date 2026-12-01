import type { LeadListQuery } from "@/lib/api/contract";

/**
 * Every business-owned key starts with ["biz", businessId] so switching
 * workspaces can never serve another tenant's cached data.
 */
export const queryKeys = {
  session: ["session"] as const,
  business: (businessId: string) => ["biz", businessId] as const,
  members: (businessId: string) => ["biz", businessId, "members"] as const,
  leads: (businessId: string) => ["biz", businessId, "leads"] as const,
  leadList: (businessId: string, query: Omit<LeadListQuery, "cursor">) =>
    ["biz", businessId, "leads", "list", query] as const,
  conversation: (businessId: string, conversationId: string) =>
    ["biz", businessId, "conversation", conversationId] as const,
  messages: (businessId: string, conversationId: string) =>
    ["biz", businessId, "conversation", conversationId, "messages"] as const,
  handoffEvents: (businessId: string, conversationId: string) =>
    ["biz", businessId, "conversation", conversationId, "handoffs"] as const,
  businessContext: (businessId: string) => ["biz", businessId, "ai-context"] as const,
  /** Under the leads key, so lead edits refresh the numbers too. */
  insights: (businessId: string, range: string) => ["biz", businessId, "leads", "insights", range] as const,
};

/** Polling intervals until the backend confirms SSE/WebSocket support. */
export const POLL_MS = {
  leads: 10_000,
  conversation: 4_000,
  pendingDelivery: 1_000,
} as const;
