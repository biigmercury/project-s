"use client";

import { useCallback, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { describeError } from "@/lib/api/errors";
import type { Conversation, ConversationDetail, Message } from "@/lib/api/types";
import { POLL_MS, queryKeys } from "@/lib/query-keys";
import { useWorkspace } from "@/lib/session/session-context";

export function useConversation(conversationId: string) {
  const { businessId } = useWorkspace();
  return useQuery({
    queryKey: queryKeys.conversation(businessId, conversationId),
    queryFn: () => api.getConversation(businessId, conversationId),
    refetchInterval: POLL_MS.conversation,
  });
}

export function useMessages(conversationId: string, enabled = true) {
  const { businessId } = useWorkspace();
  return useQuery({
    queryKey: queryKeys.messages(businessId, conversationId),
    queryFn: () => api.listMessages(businessId, conversationId),
    // Poll faster while a send is in flight so "Sending…" settles to Sent/Not sent quickly.
    refetchInterval: (query) =>
      query.state.data?.some((m) => m.deliveryState === "QUEUED")
        ? POLL_MS.pendingDelivery
        : POLL_MS.conversation,
    enabled,
  });
}

export function useHandoffEvents(conversationId: string, enabled = true) {
  const { businessId } = useWorkspace();
  return useQuery({
    queryKey: queryKeys.handoffEvents(businessId, conversationId),
    queryFn: () => api.listHandoffEvents(businessId, conversationId),
    refetchInterval: POLL_MS.conversation,
    enabled,
  });
}

/** Shared cache update after takeover/resume: no optimistic flip, the server decides the lock. */
function useApplyConversation(conversationId: string) {
  const { businessId } = useWorkspace();
  const queryClient = useQueryClient();
  return useCallback(
    (conversation: Conversation) => {
      queryClient.setQueryData<ConversationDetail>(
        queryKeys.conversation(businessId, conversationId),
        (detail) => (detail ? { ...detail, conversation } : detail),
      );
      void queryClient.invalidateQueries({
        queryKey: queryKeys.handoffEvents(businessId, conversationId),
      });
      void queryClient.invalidateQueries({ queryKey: queryKeys.leads(businessId) });
    },
    [businessId, conversationId, queryClient],
  );
}

export function useTakeOver(conversationId: string) {
  const { businessId } = useWorkspace();
  const apply = useApplyConversation(conversationId);
  return useMutation({
    mutationFn: () => api.takeOverConversation(businessId, conversationId),
    onSuccess: apply,
  });
}

export function useResumeAutomation(conversationId: string) {
  const { businessId } = useWorkspace();
  const apply = useApplyConversation(conversationId);
  return useMutation({
    mutationFn: () => api.resumeAutomation(businessId, conversationId),
    onSuccess: apply,
  });
}

export function useRetryMessage(conversationId: string) {
  const { businessId } = useWorkspace();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (messageId: string) => api.retryMessage(businessId, conversationId, messageId),
    onSuccess: (message) => {
      queryClient.setQueryData<Message[]>(queryKeys.messages(businessId, conversationId), (list) =>
        list?.map((m) => (m.id === message.id ? message : m)),
      );
    },
  });
}

// ---------------------------------------------------------------------------
// Outbox: manual replies that haven't been accepted by the server yet.
// Kept outside the query cache so polling can't wipe an unsent message.
// ---------------------------------------------------------------------------

export interface OutboxItem {
  clientMessageId: string;
  body: string;
  createdAt: string;
  state: "sending" | "failed";
  error: string | null;
}

function newClientMessageId(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `cm_${Date.now()}_${Math.random().toString(36).slice(2)}`;
}

export function useSendMessage(conversationId: string) {
  const { businessId } = useWorkspace();
  const queryClient = useQueryClient();
  const [outbox, setOutbox] = useState<OutboxItem[]>([]);

  const deliver = useCallback(
    async (item: OutboxItem) => {
      setOutbox((items) =>
        items.map((i) =>
          i.clientMessageId === item.clientMessageId ? { ...i, state: "sending", error: null } : i,
        ),
      );
      try {
        const message = await api.sendMessage(businessId, conversationId, {
          body: item.body,
          clientMessageId: item.clientMessageId,
        });
        queryClient.setQueryData<Message[]>(
          queryKeys.messages(businessId, conversationId),
          (list) => (list?.some((m) => m.id === message.id) ? list : [...(list ?? []), message]),
        );
        setOutbox((items) => items.filter((i) => i.clientMessageId !== item.clientMessageId));
        void queryClient.invalidateQueries({ queryKey: queryKeys.leads(businessId) });
        return true;
      } catch (error) {
        setOutbox((items) =>
          items.map((i) =>
            i.clientMessageId === item.clientMessageId
              ? { ...i, state: "failed", error: describeError(error) }
              : i,
          ),
        );
        return false;
      }
    },
    [businessId, conversationId, queryClient],
  );

  const send = useCallback(
    (body: string) => {
      const item: OutboxItem = {
        clientMessageId: newClientMessageId(),
        body,
        createdAt: new Date().toISOString(),
        state: "sending",
        error: null,
      };
      setOutbox((items) => [...items, item]);
      return deliver(item);
    },
    [deliver],
  );

  /** Re-sends with the same idempotency key, so a retry can never double-send. */
  const retry = useCallback(
    (clientMessageId: string) => {
      const item = outbox.find((i) => i.clientMessageId === clientMessageId);
      if (item) void deliver(item);
    },
    [deliver, outbox],
  );

  const discard = useCallback((clientMessageId: string) => {
    setOutbox((items) => items.filter((i) => i.clientMessageId !== clientMessageId));
  }, []);

  return { outbox, send, retry, discard };
}
