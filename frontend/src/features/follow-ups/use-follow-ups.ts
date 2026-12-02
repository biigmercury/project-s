"use client";

import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { POLL_MS, queryKeys } from "@/lib/query-keys";
import { useWorkspace } from "@/lib/session/session-context";

/** GET /leads/follow-ups: leads in Follow-up, soonest due first. `assignee` undefined = everyone. */
export function useFollowUpQueue(assignee: "me" | undefined, { enabled = true } = {}) {
  const { businessId } = useWorkspace();
  return useQuery({
    queryKey: queryKeys.followUps(businessId, assignee),
    queryFn: () => api.listFollowUps(businessId, { assignee }),
    select: (data) => data.items,
    refetchInterval: POLL_MS.lists,
    placeholderData: (previous) => previous,
    enabled,
  });
}

/** The signed-in user's overdue and due-today follow-ups (nav badge, dashboard summary). */
export function useMyFollowUpsDue({ enabled = true } = {}) {
  const { data } = useFollowUpQueue("me", { enabled });
  return useMemo(() => {
    if (!data) return undefined;
    return {
      overdue: data.filter((l) => l.followUpState === "OVERDUE").length,
      today: data.filter((l) => l.followUpState === "DUE_TODAY").length,
    };
  }, [data]);
}
