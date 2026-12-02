"use client";

import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { API_MODE } from "@/lib/api";
import { eventsUrl } from "@/lib/api/http-client";
import { queryKeys } from "@/lib/query-keys";

interface ChangeEvent {
  type:
    | "conversation.updated"
    | "message.created"
    | "message.updated"
    | "lead.updated"
    | "lead.deleted"
    | "connection.updated"
    | "replies.updated"
    | "settings.updated";
  conversationId?: string;
  messageId?: string;
  leadId?: string;
  at: string;
}

/**
 * Live dashboard (backend GET /businesses/:id/events, Server-Sent Events).
 * Each `change` notice carries ids only, never message text; we refetch
 * whatever is on screen. EventSource reconnects by itself (retry: 3000), and
 * the polling intervals in POLL_MS stay on as a safety net. Mock mode polls.
 */
export function useLiveUpdates(businessId: string) {
  const queryClient = useQueryClient();

  useEffect(() => {
    if (API_MODE !== "http" || typeof EventSource === "undefined") return;
    const source = new EventSource(eventsUrl(businessId), { withCredentials: true });

    const onChange = (event: MessageEvent<string>) => {
      let change: ChangeEvent;
      try {
        change = JSON.parse(event.data) as ChangeEvent;
      } catch {
        return;
      }
      const refresh = (queryKey: readonly unknown[]) => void queryClient.invalidateQueries({ queryKey });
      switch (change.type) {
        case "conversation.updated":
        case "message.created":
        case "message.updated":
        case "lead.updated":
        case "lead.deleted":
          refresh(queryKeys.conversations(businessId));
          if (change.conversationId) refresh(queryKeys.conversation(businessId, change.conversationId));
          break;
        case "connection.updated":
          refresh(queryKeys.whatsapp(businessId));
          refresh(queryKeys.conversations(businessId)); // stats show the connection state
          break;
        case "replies.updated":
          refresh(queryKeys.replies(businessId));
          break;
        case "settings.updated":
          refresh(queryKeys.settings(businessId));
          refresh(queryKeys.session); // a workspace rename arrives as settings.updated
          break;
      }
    };

    source.addEventListener("change", onChange as EventListener);
    return () => {
      source.removeEventListener("change", onChange as EventListener);
      source.close();
    };
  }, [businessId, queryClient]);
}
