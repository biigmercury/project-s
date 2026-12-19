"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type { UpdateSettingsInput } from "@/lib/api/contract";
import { POLL_MS, queryKeys } from "@/lib/query-keys";
import { useWorkspace } from "@/lib/session/session-context";

export function useSettings() {
  const { businessId } = useWorkspace();
  return useQuery({ queryKey: queryKeys.settings(businessId), queryFn: () => api.getSettings(businessId) });
}

/** Owner only. Sends only the fields that changed. */
export function useUpdateSettings() {
  const { businessId } = useWorkspace();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: UpdateSettingsInput) => api.updateSettings(businessId, input),
    onSuccess: (saved) => queryClient.setQueryData(queryKeys.settings(businessId), saved),
  });
}

/** WhatsApp connection (FR-04); polls quickly while pairing so the QR stays fresh. */
export function useWhatsApp() {
  const { businessId } = useWorkspace();
  return useQuery({
    queryKey: queryKeys.whatsapp(businessId),
    queryFn: () => api.getWhatsApp(businessId),
    refetchInterval: (query) => {
      const status = query.state.data?.status;
      return status === "CONNECTING" || status === "WAITING_QR" ? POLL_MS.whatsappPairing : 30_000;
    },
  });
}

/** Link by phone number instead of a QR; the code then arrives on the polled connection. */
export function useWhatsAppPair() {
  const { businessId } = useWorkspace();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (phone: string) => api.pairWhatsApp(businessId, phone),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: queryKeys.whatsapp(businessId) }),
  });
}

export function useWhatsAppAction() {
  const { businessId } = useWorkspace();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (action: "connect" | "disconnect" | "reconnect") => api.whatsAppAction(businessId, action),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: queryKeys.whatsapp(businessId) }),
  });
}
