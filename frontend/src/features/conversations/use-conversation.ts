"use client";

import { useCallback, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { describeError } from "@/lib/api/errors";
import type { Conversation, ConversationDetail, TimelineMessage, UserRef } from "@/lib/api/types";
import { POLL_MS, queryKeys } from "@/lib/query-keys";
import { useCurrentUser, useWorkspace } from "@/lib/session/session-context";
import { toast } from "@/components/ui/toast";

/** GET /conversations/:id: the conversation, its lead, and the merged timeline. */
export function useConversation(conversationId: string) {
  const { businessId } = useWorkspace();
  return useQuery({
    queryKey: queryKeys.conversation(businessId, conversationId),
    queryFn: () => api.getConversation(businessId, conversationId),
    // Poll faster while a send is in flight so "Sending…" settles to Sent / Not sent quickly.
    refetchInterval: (query) =>
      query.state.data?.timeline.some((i) => i.kind === "message" && i.sendState === "PENDING")
        ? POLL_MS.pendingDelivery
        : POLL_MS.conversation,
  });
}

/** After takeover/resume/close/reopen: the server's copy replaces ours, then lists and counts refresh. */
function useApplyConversation(conversationId: string) {
  const { businessId } = useWorkspace();
  const queryClient = useQueryClient();
  return useCallback(
    (conversation: Conversation) => {
      queryClient.setQueryData<ConversationDetail>(queryKeys.conversation(businessId, conversationId), (detail) =>
        detail ? { ...detail, ...conversation } : detail,
      );
      // Pick up the new timeline event and refresh lists, counts and badges.
      void queryClient.invalidateQueries({ queryKey: queryKeys.conversation(businessId, conversationId) });
      void queryClient.invalidateQueries({ queryKey: queryKeys.conversations(businessId) });
    },
    [businessId, conversationId, queryClient],
  );
}

type Optimistic = (detail: ConversationDetail, me: UserRef) => Partial<Conversation>;

/**
 * Take over, hand back and resume flip the screen at once (optimistic), then
 * the server's answer replaces it. If the server refuses (say a teammate took
 * the chat first), the old state comes back and a toast says why.
 */
function useConversationAction(
  conversationId: string,
  run: (businessId: string, id: string) => Promise<Conversation>,
  { optimistic, done }: { optimistic?: Optimistic; done: string },
) {
  const { businessId } = useWorkspace();
  const me = useCurrentUser();
  const queryClient = useQueryClient();
  const apply = useApplyConversation(conversationId);
  const key = queryKeys.conversation(businessId, conversationId);
  return useMutation({
    mutationFn: () => run(businessId, conversationId),
    onMutate: async () => {
      if (!optimistic) return { previous: undefined };
      await queryClient.cancelQueries({ queryKey: key });
      const previous = queryClient.getQueryData<ConversationDetail>(key);
      if (previous) queryClient.setQueryData<ConversationDetail>(key, { ...previous, ...optimistic(previous, me) });
      return { previous };
    },
    onError: (error, _vars, context) => {
      if (context?.previous) queryClient.setQueryData(key, context.previous);
      toast({ text: describeError(error), tone: "error" });
      void queryClient.invalidateQueries({ queryKey: key });
    },
    onSuccess: (conversation) => {
      apply(conversation);
      toast(done);
    },
  });
}

const now = () => new Date().toISOString();

export const useTakeOver = (id: string) =>
  useConversationAction(id, api.takeOver, {
    done: "You're handling this chat. Auto-reply is paused.",
    optimistic: (_d, me) => ({ mode: "HUMAN", state: "PERSON_HANDLING", takenOverBy: me, modeChangedAt: now() }),
  });
export const useResume = (id: string) =>
  useConversationAction(id, api.resume, {
    done: "Auto-reply is back on.",
    optimistic: () => ({ mode: "AUTO", state: "AUTO_REPLYING", takenOverBy: null, modeChangedAt: now() }),
  });
export const useHandBack = (id: string) =>
  useConversationAction(id, api.handBack, {
    done: "Handed back. Your team has been pinged.",
    optimistic: () => ({ mode: "NEEDS_PERSON", state: "NEEDS_PERSON", takenOverBy: null, modeChangedAt: now() }),
  });
export const useCloseConversation = (id: string) => useConversationAction(id, api.closeConversation, { done: "Conversation closed." });
export const useReopenConversation = (id: string) => useConversationAction(id, api.reopenConversation, { done: "Conversation reopened." });

export function useRetryMessage(conversationId: string) {
  const { businessId } = useWorkspace();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (messageId: string) => api.retryMessage(businessId, conversationId, messageId),
    onSuccess: ({ id }) => {
      queryClient.setQueryData<ConversationDetail>(queryKeys.conversation(businessId, conversationId), (detail) =>
        detail
          ? {
              ...detail,
              timeline: detail.timeline.map((i) =>
                i.kind === "message" && i.id === id ? { ...i, sendState: "PENDING" as const, error: null } : i,
              ),
            }
          : detail,
      );
    },
  });
}

// ---------------------------------------------------------------------------
// Outbox: manual replies the server hasn't accepted yet (network error, 409).
// Kept outside the query cache so polling can't wipe an unsent message.
// Once accepted, the message lives in the timeline with sendState PENDING → SENT/FAILED.
// ---------------------------------------------------------------------------

export interface OutboxItem {
  localId: string;
  body: string;
  createdAt: string;
  state: "sending" | "failed";
  error: string | null;
}

const localId = () => `local_${Date.now()}_${Math.random().toString(36).slice(2)}`;

export function useSendMessage(conversationId: string) {
  const { businessId } = useWorkspace();
  const queryClient = useQueryClient();
  const [outbox, setOutbox] = useState<OutboxItem[]>([]);

  const deliver = useCallback(
    async (item: OutboxItem) => {
      setOutbox((items) => items.map((i) => (i.localId === item.localId ? { ...i, state: "sending", error: null } : i)));
      try {
        const message: TimelineMessage = await api.sendMessage(businessId, conversationId, item.body);
        queryClient.setQueryData<ConversationDetail>(queryKeys.conversation(businessId, conversationId), (detail) =>
          detail && !detail.timeline.some((i) => i.id === message.id)
            ? { ...detail, timeline: [...detail.timeline, message] }
            : detail,
        );
        setOutbox((items) => items.filter((i) => i.localId !== item.localId));
        void queryClient.invalidateQueries({ queryKey: queryKeys.conversations(businessId) });
        return true;
      } catch (error) {
        setOutbox((items) =>
          items.map((i) => (i.localId === item.localId ? { ...i, state: "failed", error: describeError(error) } : i)),
        );
        return false;
      }
    },
    [businessId, conversationId, queryClient],
  );

  const send = useCallback(
    (body: string) => {
      const item: OutboxItem = { localId: localId(), body, createdAt: new Date().toISOString(), state: "sending", error: null };
      setOutbox((items) => [...items, item]);
      return deliver(item);
    },
    [deliver],
  );

  /** Only for messages the server never accepted, so a retry can't double-send. */
  const retry = useCallback(
    (id: string) => {
      const item = outbox.find((i) => i.localId === id);
      if (item) void deliver(item);
    },
    [deliver, outbox],
  );

  const discard = useCallback((id: string) => {
    setOutbox((items) => items.filter((i) => i.localId !== id));
  }, []);

  return { outbox, send, retry, discard };
}
