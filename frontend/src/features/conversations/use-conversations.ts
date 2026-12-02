"use client";

import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type { ConversationListQuery } from "@/lib/api/contract";
import { POLL_MS, queryKeys } from "@/lib/query-keys";
import { useWorkspace } from "@/lib/session/session-context";

/** Rows fill before "Load more"; the backend allows up to 100 per page. */
const PAGE_SIZE = 50;

/** GET /conversations: needs-a-person first, then newest activity. */
export function useConversationList(query: Omit<ConversationListQuery, "cursor" | "limit">) {
  const { businessId } = useWorkspace();
  return useInfiniteQuery({
    queryKey: queryKeys.conversationList(businessId, query),
    queryFn: ({ pageParam }) =>
      api.listConversations(businessId, { ...query, cursor: pageParam ?? undefined, limit: PAGE_SIZE }),
    initialPageParam: null as string | null,
    getNextPageParam: (lastPage) => lastPage.nextCursor,
    refetchInterval: POLL_MS.lists,
    placeholderData: (previous) => previous,
  });
}

/** GET /conversations/summary: banner and status-tab counts. */
export function useConversationSummary() {
  const { businessId } = useWorkspace();
  return useQuery({
    queryKey: queryKeys.conversationSummary(businessId),
    queryFn: () => api.getConversationSummary(businessId),
    refetchInterval: POLL_MS.lists,
  });
}

const ATTENTION_LIMIT = 100;

/**
 * Conversations waiting for a person (FR-10): count for the nav badge and
 * banner, plus how long the longest-waiting customer has waited.
 */
export function useNeedsHumanCount() {
  const { businessId } = useWorkspace();
  const query: Omit<ConversationListQuery, "cursor"> = { state: "NEEDS_PERSON", limit: ATTENTION_LIMIT };
  return useQuery({
    queryKey: queryKeys.conversationList(businessId, query),
    queryFn: () => api.listConversations(businessId, query),
    refetchInterval: POLL_MS.lists,
    select: (page) => ({
      count: page.items.length,
      hasMore: page.nextCursor !== null,
      /** ISO strings sort by time. */
      oldestWaitingSince: page.items.reduce<string | null>((oldest, c) => {
        const at = c.modeChangedAt;
        return at && (!oldest || at < oldest) ? at : oldest;
      }, null),
    }),
  });
}
