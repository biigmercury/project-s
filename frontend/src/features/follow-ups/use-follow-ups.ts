"use client";

import { useMemo } from "react";
import { useInfiniteQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type { AssigneeFilter, LeadListQuery } from "@/lib/api/contract";
import { POLL_MS, queryKeys } from "@/lib/query-keys";
import { useWorkspace } from "@/lib/session/session-context";
import { followUpGroupKey } from "./group-follow-ups";

const PAGE_SIZE = 50;

/** Follow-up queue (FR-11), soonest first. `assignee` undefined = everyone. */
export function useFollowUpQueue(assignee: AssigneeFilter | undefined, { enabled = true } = {}) {
  const { businessId } = useWorkspace();
  const query: Omit<LeadListQuery, "cursor" | "limit"> = { followUp: "queue", assignee };
  return useInfiniteQuery({
    // Lives under the leads key, so lead edits (useUpdateLead) refresh it too.
    queryKey: queryKeys.leadList(businessId, query),
    queryFn: ({ pageParam }) =>
      api.listLeads(businessId, { ...query, cursor: pageParam ?? undefined, limit: PAGE_SIZE }),
    initialPageParam: null as string | null,
    getNextPageParam: (lastPage) => lastPage.nextCursor,
    refetchInterval: POLL_MS.leads,
    placeholderData: (previous) => previous,
    enabled,
  });
}

/**
 * The signed-in user's overdue and due-today follow-ups, for the nav badge and
 * dashboard summary. Shares its cache with the Follow-ups page's "Mine" view.
 * Only the first page is counted; `hasMore` means there may be more.
 */
export function useMyFollowUpsDue({ enabled = true } = {}) {
  const queue = useFollowUpQueue("me", { enabled });
  const { data, dataUpdatedAt } = queue;
  return useMemo(() => {
    if (!data) return undefined;
    // Count against the last fetch time (refreshed every poll), not the clock in render.
    const now = new Date(dataUpdatedAt);
    let overdue = 0;
    let today = 0;
    for (const { lead } of data.pages[0]?.items ?? []) {
      if (!lead.followUpDueAt) continue;
      const key = followUpGroupKey(lead.followUpDueAt, now);
      if (key === "overdue") overdue += 1;
      else if (key === "today") today += 1;
    }
    return { overdue, today, hasMore: Boolean(data.pages[0]?.nextCursor) };
  }, [data, dataUpdatedAt]);
}
