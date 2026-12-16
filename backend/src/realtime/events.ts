// Live updates: the worker and API publish small change notices to Redis; the API
// streams them to dashboards over Server-Sent Events. Notices carry ids only, never
// message text, so the frontend refetches what it needs.
import { redisConnection } from "../queue/index.js";
import { logger } from "../lib/logger.js";

export type RealtimeEvent =
  | { type: "conversation.updated"; conversationId: string }
  | { type: "message.created"; conversationId: string; messageId: string }
  | { type: "message.updated"; conversationId: string; messageId: string }
  | { type: "lead.updated"; leadId: string; conversationId?: string }
  | { type: "lead.deleted"; leadId: string }
  | { type: "connection.updated" }
  | { type: "replies.updated" }
  | { type: "settings.updated" }
  | { type: "notification.created" }
  | { type: "scheduled.updated" }
  | { type: "broadcast.updated" }
  | { type: "sync.updated" }
  | { type: "contacts.updated" }
  | { type: "members.updated" };

export const channelFor = (businessId: string) => `biz-events:${businessId}`;
export const CHANNEL_PATTERN = "biz-events:*";

export function publish(businessId: string, event: RealtimeEvent): void {
  redisConnection()
    .publish(channelFor(businessId), JSON.stringify({ ...event, at: new Date().toISOString() }))
    .catch((err) => logger.warn({ businessId, type: event.type, err: String(err) }, "realtime publish failed"));
}
