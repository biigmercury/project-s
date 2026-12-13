"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type { BroadcastInput } from "@/lib/api/contract";
import { POLL_MS, queryKeys } from "@/lib/query-keys";
import { useWorkspace } from "@/lib/session/session-context";
import { toast } from "@/components/ui/toast";

/** Broadcast history; polls quickly while one is sending so progress moves. */
export function useBroadcasts() {
  const { businessId } = useWorkspace();
  return useQuery({
    queryKey: queryKeys.broadcasts(businessId),
    queryFn: () => api.listBroadcasts(businessId),
    select: (d) => d.items,
    refetchInterval: (q) => (q.state.data?.items.some((b) => b.state === "SENDING") ? POLL_MS.broadcastSending : false),
  });
}

export function useBroadcastEstimate(listId: string | null, enabled: boolean) {
  const { businessId } = useWorkspace();
  return useQuery({
    queryKey: [...queryKeys.broadcasts(businessId), "estimate", listId],
    queryFn: () => api.estimateBroadcast(businessId, { listId }),
    enabled,
  });
}

function useBroadcastsChanged() {
  const { businessId } = useWorkspace();
  const queryClient = useQueryClient();
  return () => {
    void queryClient.invalidateQueries({ queryKey: queryKeys.broadcasts(businessId) });
    void queryClient.invalidateQueries({ queryKey: ["biz", businessId, "billing"] });
  };
}

export function useSendBroadcast() {
  const { businessId } = useWorkspace();
  const changed = useBroadcastsChanged();
  return useMutation({
    mutationFn: (input: BroadcastInput) => api.sendBroadcast(businessId, input),
    onSuccess: (b) => {
      changed();
      toast(b.state === "DRAFT" ? `"${b.name}" is scheduled.` : `"${b.name}" is sending.`);
    },
  });
}

export function usePauseResume() {
  const { businessId } = useWorkspace();
  const changed = useBroadcastsChanged();
  return useMutation({
    mutationFn: ({ id, action }: { id: string; action: "pause" | "resume" }) =>
      action === "pause" ? api.pauseBroadcast(businessId, id) : api.resumeBroadcast(businessId, id),
    onSuccess: (b) => {
      changed();
      toast(b.state === "PAUSED" ? `"${b.name}" paused.` : `"${b.name}" resumed.`);
    },
  });
}
