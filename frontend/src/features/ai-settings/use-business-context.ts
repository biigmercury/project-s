"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type { UpdateBusinessContextInput } from "@/lib/api/contract";
import { queryKeys } from "@/lib/query-keys";
import { useWorkspace } from "@/lib/session/session-context";

export function useBusinessContext() {
  const { businessId } = useWorkspace();
  return useQuery({
    queryKey: queryKeys.businessContext(businessId),
    queryFn: () => api.getBusinessContext(businessId),
  });
}

export function useUpdateBusinessContext() {
  const { businessId } = useWorkspace();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: UpdateBusinessContextInput) => api.updateBusinessContext(businessId, input),
    onSuccess: (saved) => queryClient.setQueryData(queryKeys.businessContext(businessId), saved),
  });
}
