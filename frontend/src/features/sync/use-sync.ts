"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type { LeadStatus, SortMode } from "@/lib/api/types";
import { POLL_MS, queryKeys } from "@/lib/query-keys";
import { useWorkspace } from "@/lib/session/session-context";
import { toast } from "@/components/ui/toast";

export function useSync() {
  const { businessId } = useWorkspace();
  return useQuery({
    queryKey: queryKeys.sync(businessId),
    queryFn: () => api.getSync(businessId),
    refetchInterval: (q) => (q.state.data?.status === "SYNCING" || q.state.data?.status === "SORTING" ? POLL_MS.syncRunning : false),
  });
}

export function useStartSync() {
  const { businessId } = useWorkspace();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { sortMode: SortMode; consent: boolean }) => api.startSync(businessId, input),
    onSuccess: (data) => {
      queryClient.setQueryData(queryKeys.sync(businessId), data);
      // Starting a sync unlinks the number for a fresh scan, so the connection and the
      // numbers list both change — refetch them instead of leaving a stale "Connected".
      void queryClient.invalidateQueries({ queryKey: queryKeys.whatsapp(businessId) });
      void queryClient.invalidateQueries({ queryKey: queryKeys.numbers(businessId) });
      toast({ text: "Sync started. This can take a few minutes.", tone: "info" });
    },
  });
}

export function useCancelSync() {
  const { businessId } = useWorkspace();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => api.cancelSync(businessId),
    onSuccess: (data) => {
      queryClient.setQueryData(queryKeys.sync(businessId), data);
      // Cancelling can leave the number unlinked, so refresh connection + numbers too.
      void queryClient.invalidateQueries({ queryKey: queryKeys.whatsapp(businessId) });
      void queryClient.invalidateQueries({ queryKey: queryKeys.numbers(businessId) });
    },
  });
}

export function useReview(enabled = true) {
  const { businessId } = useWorkspace();
  return useQuery({
    queryKey: queryKeys.review(businessId),
    queryFn: () => api.listReview(businessId),
    select: (d) => d.items,
    enabled,
  });
}

export function useResolveReview() {
  const { businessId } = useWorkspace();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ leadId, status }: { leadId: string; status: LeadStatus }) => api.resolveReview(businessId, leadId, { status }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.sync(businessId) });
      void queryClient.invalidateQueries({ queryKey: queryKeys.conversations(businessId) });
    },
  });
}

export function useNumbers() {
  const { businessId } = useWorkspace();
  return useQuery({
    queryKey: queryKeys.numbers(businessId),
    queryFn: () => api.listNumbers(businessId),
    select: (d) => d.items,
    // A number links out of band once its QR/code is scanned, so poll while any is
    // still pairing to pick up the linked number without needing a page change.
    refetchInterval: (query) =>
      query.state.data?.items.some((n) => n.status === "WAITING_QR" || n.status === "CONNECTING") ? POLL_MS.whatsappPairing : false,
  });
}

export function useAddNumber() {
  const { businessId } = useWorkspace();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (label: string) => api.addNumber(businessId, { label }),
    onSuccess: (n) => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.numbers(businessId) });
      toast(`"${n.label}" added. Link the phone by scanning its QR code.`);
    },
  });
}
