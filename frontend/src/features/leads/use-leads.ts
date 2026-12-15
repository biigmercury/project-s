"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type { UpdateLeadInput } from "@/lib/api/contract";
import type { ConversationDetail, Lead } from "@/lib/api/types";
import { queryKeys } from "@/lib/query-keys";
import { useWorkspace } from "@/lib/session/session-context";
import { displayLeadName } from "@/lib/format";
import { toast } from "@/components/ui/toast";
import { burstConfetti } from "@/components/ui/motion";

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
  return (lead: Lead, input?: UpdateLeadInput) => {
    // The one moment worth confetti: a customer just marked Converted.
    if (input?.status === "CONVERTED" && lead.status === "CONVERTED") {
      toast(`${displayLeadName(lead)} is now a customer.`);
      burstConfetti();
    }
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

type FollowUpPage = Awaited<ReturnType<typeof api.listFollowUps>>;

/**
 * Lead changes show at once (optimistic): the open conversation's lead and the
 * follow-up queue update before the server answers, and roll back if it refuses.
 */
function useOptimisticLead() {
  const { businessId } = useWorkspace();
  const queryClient = useQueryClient();
  const conversationQueries = { queryKey: ["biz", businessId, "conversation"], predicate: (q: { queryKey: readonly unknown[] }) => q.queryKey.length === 4 };
  const followUpQueries = { queryKey: ["biz", businessId, "conversations", "follow-ups"] };

  const onMutate = async ({ leadId, input }: { leadId: string; input: UpdateLeadInput }) => {
    await queryClient.cancelQueries(conversationQueries);
    await queryClient.cancelQueries(followUpQueries);
    const snapshot = [
      ...queryClient.getQueriesData<ConversationDetail>(conversationQueries),
      ...queryClient.getQueriesData<FollowUpPage>(followUpQueries),
    ];
    queryClient.setQueriesData<ConversationDetail>(conversationQueries, (detail) =>
      detail && detail.lead.id === leadId ? { ...detail, lead: { ...detail.lead, ...input } as Lead } : detail,
    );
    queryClient.setQueriesData<FollowUpPage>(followUpQueries, (page) => {
      if (!page) return page;
      // Leaving Follow-up (done, converted, lost) takes it off the queue; a new date moves it.
      const leaves = input.status !== undefined && input.status !== "FOLLOW_UP";
      return {
        ...page,
        items: leaves
          ? page.items.filter((i) => i.id !== leadId)
          : page.items.map((i) => (i.id === leadId && input.followUpDueAt ? { ...i, followUpDueAt: input.followUpDueAt } : i)),
      };
    });
    return { snapshot };
  };

  const onError = (_error: unknown, _vars: unknown, context?: { snapshot: [readonly unknown[], unknown][] }) => {
    context?.snapshot.forEach(([key, data]) => queryClient.setQueryData(key, data));
  };

  return { onMutate, onError };
}

export function useUpdateLead(leadId: string) {
  const { businessId } = useWorkspace();
  const onSuccess = useLeadSaved();
  const { onMutate, onError } = useOptimisticLead();
  return useMutation({
    mutationFn: (input: UpdateLeadInput) => api.updateLead(businessId, leadId, input),
    onMutate: (input) => onMutate({ leadId, input }),
    onError,
    // The details panel shows "Saved" next to its button, so no toast here (except a conversion).
    onSuccess: (lead, input) => onSuccess(lead, input),
  });
}

/** Same as useUpdateLead, for lists where each call names its lead (follow-up row actions). */
export function useUpdateAnyLead() {
  const { businessId } = useWorkspace();
  const onSuccess = useLeadSaved();
  const { onMutate, onError } = useOptimisticLead();
  return useMutation({
    mutationFn: ({ leadId, input }: { leadId: string; input: UpdateLeadInput }) =>
      api.updateLead(businessId, leadId, input),
    onMutate,
    onError,
    onSuccess: (lead, { input }) => onSuccess(lead, input),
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
