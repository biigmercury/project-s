import type { ConversationListQuery } from "@/lib/api/contract";
import type { StatsPeriod } from "@/lib/api/types";

/**
 * Every business-owned key starts with ["biz", businessId] so switching
 * workspaces can never serve another tenant's cached data.
 *
 * Lists, counts, follow-ups and stats all sit under ["biz", id, "conversations"],
 * so one invalidation refreshes everything a lead or conversation change affects.
 */
export const queryKeys = {
  session: ["session"] as const,
  business: (b: string) => ["biz", b] as const,
  members: (b: string) => ["biz", b, "members"] as const,

  conversations: (b: string) => ["biz", b, "conversations"] as const,
  conversationList: (b: string, q: Omit<ConversationListQuery, "cursor">) =>
    ["biz", b, "conversations", "list", q] as const,
  conversationSummary: (b: string) => ["biz", b, "conversations", "summary"] as const,
  followUps: (b: string, assignee: string | undefined) => ["biz", b, "conversations", "follow-ups", assignee ?? "all"] as const,
  stats: (b: string, period: StatsPeriod) => ["biz", b, "conversations", "stats", period] as const,
  unmatched: (b: string) => ["biz", b, "conversations", "unmatched"] as const,

  conversation: (b: string, conversationId: string) => ["biz", b, "conversation", conversationId] as const,

  replies: (b: string) => ["biz", b, "replies"] as const,
  settings: (b: string) => ["biz", b, "settings"] as const,
  whatsapp: (b: string) => ["biz", b, "whatsapp"] as const,
};

/**
 * Polling is the fallback; with the backend's SSE stream connected (see
 * use-live-updates) these only catch anything a dropped stream missed.
 */
export const POLL_MS = {
  lists: 10_000,
  conversation: 4_000,
  pendingDelivery: 1_000,
  whatsappPairing: 3_000,
  live: 60_000,
} as const;
