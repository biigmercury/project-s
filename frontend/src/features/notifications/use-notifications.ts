"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type { NotificationSettings } from "@/lib/api/types";
import { POLL_MS, queryKeys } from "@/lib/query-keys";
import { useWorkspace } from "@/lib/session/session-context";

export function useNotifications() {
  const { businessId } = useWorkspace();
  return useQuery({
    queryKey: queryKeys.notifications(businessId),
    queryFn: () => api.listNotifications(businessId, {}),
    refetchInterval: POLL_MS.notifications,
    refetchIntervalInBackground: true,
  });
}

export function useMarkNotificationsRead() {
  const { businessId } = useWorkspace();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { ids: string[] } | { all: true }) => api.markNotificationsRead(businessId, input),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: queryKeys.notifications(businessId) }),
  });
}

export function useNotificationSettings() {
  const { businessId } = useWorkspace();
  return useQuery({
    queryKey: queryKeys.notificationSettings(businessId),
    queryFn: () => api.getNotificationSettings(businessId),
  });
}

export function useUpdateNotificationSettings() {
  const { businessId } = useWorkspace();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: Partial<NotificationSettings>) => api.updateNotificationSettings(businessId, input),
    onSuccess: (data) => queryClient.setQueryData(queryKeys.notificationSettings(businessId), data),
  });
}
