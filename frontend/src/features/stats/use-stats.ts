"use client";

import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type { StatsPeriod } from "@/lib/api/types";
import { queryKeys } from "@/lib/query-keys";
import { useWorkspace } from "@/lib/session/session-context";

/** GET /stats (FR-17). Numbers, not a live feed: refresh every minute. */
export function useStats(period: StatsPeriod) {
  const { businessId } = useWorkspace();
  return useQuery({
    queryKey: queryKeys.stats(businessId, period),
    queryFn: () => api.getStats(businessId, period),
    refetchInterval: 60_000,
    placeholderData: (previous) => previous,
  });
}

/** GET /stats/unmatched: customer messages no keyword caught, newest first. */
export function useUnmatched(limit = 50) {
  const { businessId } = useWorkspace();
  return useQuery({
    queryKey: queryKeys.unmatched(businessId),
    queryFn: () => api.listUnmatched(businessId, limit),
    select: (data) => data.items,
    refetchInterval: 60_000,
  });
}
