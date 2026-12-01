"use client";

import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type { LeadListQuery, UpdateLeadInput } from "@/lib/api/contract";
import type { ConversationDetail, Lead } from "@/lib/api/types";
import { POLL_MS, queryKeys } from "@/lib/query-keys";
import { useWorkspace } from "@/lib/session/session-context";

// Larger pages so each category row fills before "Load more".
const PAGE_SIZE = 50;

export function useLeadList(query: Omit<LeadListQuery, "cursor" | "limit">) {
  const { businessId } = useWorkspace();
  return useInfiniteQuery({
    queryKey: queryKeys.leadList(businessId, query),
    queryFn: ({ pageParam }) =>
      api.listLeads(businessId, { ...query, cursor: pageParam ?? undefined, limit: PAGE_SIZE }),
    initialPageParam: null as string | null,
    getNextPageParam: (lastPage) => lastPage.nextCursor,
    refetchInterval: POLL_MS.leads,
    placeholderData: (previous) => previous,
  });
}

const ATTENTION_LIMIT = 100;

/** Count of conversations waiting for a person. Drives the alert banner and nav badge (FR-10). */
export function useNeedsHumanCount() {
  const { businessId } = useWorkspace();
  const query: LeadListQuery = { attention: "needs_human", limit: ATTENTION_LIMIT };
  return useQuery({
    queryKey: queryKeys.leadList(businessId, query),
    queryFn: () => api.listLeads(businessId, query),
    refetchInterval: POLL_MS.leads,
    select: (page) => ({
      count: page.items.length,
      hasMore: page.nextCursor !== null,
      /** When the longest-waiting customer was handed off (ISO strings sort by time). */
      oldestWaitingSince: page.items.reduce<string | null>((oldest, item) => {
        const at = item.conversation?.pausedAt ?? null;
        return at && (!oldest || at < oldest) ? at : oldest;
      }, null),
    }),
  });
}

export function useMembers() {
  const { businessId } = useWorkspace();
  return useQuery({
    queryKey: queryKeys.members(businessId),
    queryFn: () => api.listMembers(businessId),
    staleTime: 60_000,
  });
}

export function useUpdateLead(leadId: string) {
  const { businessId } = useWorkspace();
  const onSuccess = useLeadSaved();
  return useMutation({
    mutationFn: (input: UpdateLeadInput) => api.updateLead(businessId, leadId, input),
    onSuccess,
  });
}

/** Same as useUpdateLead, for lists where each call names its lead (follow-up row actions). */
export function useUpdateAnyLead() {
  const { businessId } = useWorkspace();
  const onSuccess = useLeadSaved();
  return useMutation({
    mutationFn: ({ leadId, input }: { leadId: string; input: UpdateLeadInput }) =>
      api.updateLead(businessId, leadId, input),
    onSuccess,
  });
}

function useLeadSaved() {
  const { businessId } = useWorkspace();
  const queryClient = useQueryClient();
  return (lead: Lead) => {
    // Patch any open conversation that shows this lead, then refresh lists.
    queryClient.setQueriesData<ConversationDetail>(
      {
        queryKey: ["biz", businessId, "conversation"],
        // Only the detail entries (["biz", id, "conversation", convId]), not messages/handoffs.
        predicate: (q) => q.queryKey.length === 4,
      },
      (detail) => (detail && detail.lead.id === lead.id ? { ...detail, lead } : detail),
    );
    void queryClient.invalidateQueries({ queryKey: queryKeys.leads(businessId) });
  };
}
