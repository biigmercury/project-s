"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type { UpdateLeadInput } from "@/lib/api/contract";
import type { ConversationDetail, Lead } from "@/lib/api/types";
import { queryKeys } from "@/lib/query-keys";
import { useWorkspace } from "@/lib/session/session-context";

export function useMembers() {
  const { businessId } = useWorkspace();
  return useQuery({
    queryKey: queryKeys.members(businessId),
    queryFn: () => api.listMembers(businessId),
    select: (data) => data.items,
    staleTime: 60_000,
  });
}

/** After a lead changes: patch any open conversation showing it, then refresh lists and counts. */
function useLeadSaved() {
  const { businessId } = useWorkspace();
  const queryClient = useQueryClient();
  return (lead: Lead) => {
    queryClient.setQueriesData<ConversationDetail>(
      {
        queryKey: ["biz", businessId, "conversation"],
        predicate: (q) => q.queryKey.length === 4,
      },
      (detail) => (detail && detail.lead.id === lead.id ? { ...detail, lead } : detail),
    );
    void queryClient.invalidateQueries({ queryKey: queryKeys.conversations(businessId) });
    // The timeline gains STATUS_CHANGED / ASSIGNED events.
    void queryClient.invalidateQueries({ queryKey: ["biz", businessId, "conversation"] });
  };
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

/** Owner only (FR-15): deletes the lead and all its messages. */
export function useDeleteLead() {
  const { businessId } = useWorkspace();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (leadId: string) => api.deleteLead(businessId, leadId),
    onSuccess: () => {
      queryClient.removeQueries({ queryKey: ["biz", businessId, "conversation"] });
      void queryClient.invalidateQueries({ queryKey: queryKeys.conversations(businessId) });
    },
  });
}
