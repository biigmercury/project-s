"use client";

import { useQuery } from "@tanstack/react-query";
import { queryKeys } from "@/lib/query-keys";
import { useWorkspace } from "@/lib/session/session-context";
import { fetchAllLeads } from "@/features/leads/fetch-all-leads";
import { computeInsights, type InsightsRange } from "./compute-insights";

/** Built client-side from at most this many leads (ASSUMPTION I1). */
export const MAX_INSIGHTS_LEADS = 2000;

export function useInsights(range: InsightsRange) {
  const { businessId } = useWorkspace();
  return useQuery({
    queryKey: queryKeys.insights(businessId, range),
    queryFn: async () => {
      const { items, tooMany } = await fetchAllLeads(businessId, {}, MAX_INSIGHTS_LEADS);
      return { insights: computeInsights(items, range), partial: tooMany };
    },
    // Numbers, not a live feed: refresh every minute and when the tab regains focus.
    refetchInterval: 60_000,
    placeholderData: (previous) => previous,
  });
}
