"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { queryKeys } from "@/lib/query-keys";
import { useWorkspace } from "@/lib/session/session-context";
import { toast } from "@/components/ui/toast";

const when = (iso: string) => new Date(iso).toLocaleString(undefined, { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

/** Scheduled follow-up messages (PRD v4), soonest first. */
export function useScheduled(query: { leadId?: string; state?: "SCHEDULED" } = {}) {
  const { businessId } = useWorkspace();
  return useQuery({
    queryKey: [...queryKeys.scheduled(businessId), query],
    queryFn: () => api.listScheduled(businessId, query),
    select: (d) => d.items,
  });
}

function useScheduledChanged() {
  const { businessId } = useWorkspace();
  const queryClient = useQueryClient();
  return () => void queryClient.invalidateQueries({ queryKey: queryKeys.scheduled(businessId) });
}

export function useScheduleMessage() {
  const { businessId } = useWorkspace();
  const changed = useScheduledChanged();
  return useMutation({
    mutationFn: (input: { leadId: string; text: string; sendAt: string }) => api.scheduleMessage(businessId, input),
    onSuccess: (m) => {
      changed();
      toast(`Follow-up scheduled for ${when(m.sendAt)}.`);
    },
  });
}

export function useUpdateScheduled() {
  const { businessId } = useWorkspace();
  const changed = useScheduledChanged();
  return useMutation({
    mutationFn: ({ id, ...input }: { id: string; text?: string; sendAt?: string }) => api.updateScheduled(businessId, id, input),
    onSuccess: (m) => {
      changed();
      toast(`Scheduled message saved for ${when(m.sendAt)}.`);
    },
  });
}

export function useCancelScheduled() {
  const { businessId } = useWorkspace();
  const changed = useScheduledChanged();
  return useMutation({
    mutationFn: (id: string) => api.cancelScheduled(businessId, id),
    onSuccess: () => {
      changed();
      toast("Scheduled message cancelled.");
    },
  });
}
