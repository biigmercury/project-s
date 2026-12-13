"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { queryKeys } from "@/lib/query-keys";
import { useWorkspace } from "@/lib/session/session-context";
import { toast } from "@/components/ui/toast";

export function currentMonth(now = new Date()): string {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}

export function useBilling(month: string, { enabled = true }: { enabled?: boolean } = {}) {
  const { businessId } = useWorkspace();
  return useQuery({ queryKey: queryKeys.billing(businessId, month), queryFn: () => api.getBilling(businessId, month), enabled });
}

export function useSetSpendLimit() {
  const { businessId } = useWorkspace();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (limitMinor: number | null) => api.setSpendLimit(businessId, { limitMinor }),
    onSuccess: (b) => {
      void queryClient.invalidateQueries({ queryKey: ["biz", businessId, "billing"] });
      toast(b.limitMinor ? "Spending limit saved." : "Spending limit removed.");
    },
  });
}
