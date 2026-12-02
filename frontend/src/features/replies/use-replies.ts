"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type { ReplyInput } from "@/lib/api/contract";
import type { Reply } from "@/lib/api/types";
import { queryKeys } from "@/lib/query-keys";
import { useWorkspace } from "@/lib/session/session-context";

/** The reply library (FR-03), in welcome-menu order. */
export function useReplies() {
  const { businessId } = useWorkspace();
  return useQuery({
    queryKey: queryKeys.replies(businessId),
    queryFn: () => api.listReplies(businessId),
    select: (data) => data.items,
  });
}

function useInvalidateReplies() {
  const { businessId } = useWorkspace();
  const queryClient = useQueryClient();
  return () => void queryClient.invalidateQueries({ queryKey: queryKeys.replies(businessId) });
}

export function useSaveReply() {
  const { businessId } = useWorkspace();
  const invalidate = useInvalidateReplies();
  return useMutation({
    mutationFn: ({ id, input }: { id: string | null; input: ReplyInput }): Promise<Reply> =>
      id ? api.updateReply(businessId, id, input) : api.createReply(businessId, input),
    onSuccess: invalidate,
  });
}

/** Turn a reply on or off without opening it. */
export function useToggleReply() {
  const { businessId } = useWorkspace();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, active }: { id: string; active: boolean }) => api.updateReply(businessId, id, { active }),
    onSuccess: (saved) => {
      queryClient.setQueryData<{ items: Reply[] }>(queryKeys.replies(businessId), (data) =>
        data ? { items: data.items.map((r) => (r.id === saved.id ? saved : r)) } : data,
      );
    },
  });
}

export function useDeleteReply() {
  const { businessId } = useWorkspace();
  const invalidate = useInvalidateReplies();
  return useMutation({ mutationFn: (id: string) => api.deleteReply(businessId, id), onSuccess: invalidate });
}

/** Sets the welcome-menu order; the list reorders immediately and rolls back on error. */
export function useReorderReplies() {
  const { businessId } = useWorkspace();
  const queryClient = useQueryClient();
  const key = queryKeys.replies(businessId);
  return useMutation({
    mutationFn: (order: string[]) => api.setReplyOrder(businessId, order),
    onMutate: async (order) => {
      await queryClient.cancelQueries({ queryKey: key });
      const previous = queryClient.getQueryData<{ items: Reply[] }>(key);
      if (previous) {
        const byId = new Map(previous.items.map((r) => [r.id, r]));
        queryClient.setQueryData(key, {
          items: order.map((id, i) => ({ ...byId.get(id)!, menuOrder: i + 1 })),
        });
      }
      return { previous };
    },
    onError: (_error, _order, context) => {
      if (context?.previous) queryClient.setQueryData(key, context.previous);
    },
    onSettled: () => void queryClient.invalidateQueries({ queryKey: key }),
  });
}

/** Reply tester (FR-18): what would be sent; sends nothing. */
export function useTestReply() {
  const { businessId } = useWorkspace();
  return useMutation({ mutationFn: (text: string) => api.testReply(businessId, text) });
}
