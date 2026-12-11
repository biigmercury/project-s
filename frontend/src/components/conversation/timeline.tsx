"use client";

import { useLayoutEffect, useRef, type ReactNode } from "react";
import { Archive, ArchiveRestore, BellOff, Hand, Play, Siren, Tag, Undo2, UserRound } from "lucide-react";
import type { TimelineEvent, TimelineItem, TimelineMessage } from "@/lib/api/types";
import type { OutboxItem } from "@/features/conversations/use-conversation";
import { LEAD_STATUS_SHORT_LABEL, isLeadStatus } from "@/lib/domain/lead-status";
import { formatDayHeading, formatTime, isSameDay } from "@/lib/format";
import { MessageBubble, OutboxBubble } from "./message-bubble";

type Entry =
  | { kind: "message"; at: string; key: string; message: TimelineMessage }
  | { kind: "event"; at: string; key: string; event: TimelineEvent }
  | { kind: "outbox"; at: string; key: string; item: OutboxItem };

interface TimelineProps {
  /** GET /conversations/:id timeline: messages and events, oldest first. */
  items: TimelineItem[];
  outbox: OutboxItem[];
  currentUserId: string;
  canRetry: (message: TimelineMessage) => boolean;
  onRetryMessage: (messageId: string) => void;
  retryingMessageId: string | null;
  onRetryOutbox: (clientMessageId: string) => void;
  onDiscardOutbox: (clientMessageId: string) => void;
}

const NEAR_BOTTOM_PX = 120;
/** Same-timestamp tie-break: a message, then the handoff it caused, then local unsent replies. */
const KIND_ORDER: Record<Entry["kind"], number> = { message: 0, event: 1, outbox: 2 };

/**
 * Messages, handoff events (who paused/resumed) and unsent replies in one
 * chronological stream, grouped by day. Sticks to the bottom as new messages
 * arrive unless the user has scrolled up to read history.
 */
export function Timeline({
  items,
  outbox,
  currentUserId,
  canRetry,
  onRetryMessage,
  retryingMessageId,
  onRetryOutbox,
  onDiscardOutbox,
}: TimelineProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const stickToBottom = useRef(true);

  const entries: Entry[] = [
    ...items.map((i): Entry =>
      i.kind === "message"
        ? { kind: "message", at: i.createdAt, key: i.id, message: i }
        : { kind: "event", at: i.createdAt, key: i.id, event: i },
    ),
    ...outbox.map((o): Entry => ({ kind: "outbox", at: o.createdAt, key: o.localId, item: o })),
  ].sort((a, b) => a.at.localeCompare(b.at) || KIND_ORDER[a.kind] - KIND_ORDER[b.kind]);

  // Re-stick when the last entry changes OR grows (e.g. a send turns into "Not sent" + Retry).
  const last = entries.at(-1);
  const lastSignature = last
    ? `${entries.length}:${last.key}:${
        last.kind === "message" ? last.message.sendState : last.kind === "outbox" ? last.item.state : ""
      }`
    : "";

  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (el && stickToBottom.current) el.scrollTop = el.scrollHeight;
  }, [lastSignature]);

  const rows: ReactNode[] = [];
  entries.forEach((entry, index) => {
    const previous = entries[index - 1];
    if (!previous || !isSameDay(previous.at, entry.at)) {
      rows.push(
        <li key={`day-${entry.key}`} className="flex justify-center py-2">
          <span className="rounded-full bg-surface-3 px-3 py-1 text-xs font-medium text-ink-muted">
            {formatDayHeading(entry.at)}
          </span>
        </li>,
      );
    }
    rows.push(
      <li key={entry.key}>
        {entry.kind === "message" ? (
          <MessageBubble
            message={entry.message}
            currentUserId={currentUserId}
            onRetry={canRetry(entry.message) ? () => onRetryMessage(entry.message.id) : undefined}
            retrying={retryingMessageId === entry.message.id}
          />
        ) : entry.kind === "event" ? (
          <EventRow event={entry.event} currentUserId={currentUserId} />
        ) : (
          <OutboxBubble
            item={entry.item}
            onRetry={() => onRetryOutbox(entry.item.localId)}
            onDiscard={() => onDiscardOutbox(entry.item.localId)}
          />
        )}
      </li>,
    );
  });

  return (
    <div
      ref={scrollRef}
      onScroll={(event) => {
        const el = event.currentTarget;
        stickToBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < NEAR_BOTTOM_PX;
      }}
      className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 py-4 sm:px-5"
      tabIndex={0}
      aria-label="Conversation history"
    >
      {entries.length === 0 ? (
        <p className="py-10 text-center text-sm text-ink-muted">No messages in this conversation yet.</p>
      ) : (
        <ol className="space-y-2.5" aria-live="polite" aria-relevant="additions">
          {rows}
        </ol>
      )}
    </div>
  );
}

/** "ENGAGED -> FOLLOW_UP" → "Engaged → Follow-up". */
function statusChange(detail: string | null): string | null {
  const parts = detail?.split(/\s*->\s*/);
  if (!parts || parts.length !== 2) return detail;
  const label = (s: string) => (isLeadStatus(s) ? LEAD_STATUS_SHORT_LABEL[s] : s);
  return `${label(parts[0]!)} → ${label(parts[1]!)}`;
}

function EventRow({ event, currentUserId }: { event: TimelineEvent; currentUserId: string }) {
  const actor = event.actor ? (event.actor.id === currentUserId ? "You" : event.actor.name) : null;
  let icon: ReactNode;
  let text: string;
  let tone = "bg-surface-3 text-ink-muted";

  switch (event.type) {
    case "HANDOFF_REQUESTED":
      icon = <Siren className="size-3.5" aria-hidden />;
      text = `Auto-reply paused: needs a person${event.detail ? ` · ${event.detail}` : ""}`;
      tone = "bg-danger-soft text-danger-text";
      break;
    case "TAKEN_OVER":
      icon = <Hand className="size-3.5" aria-hidden />;
      text = `${actor ?? "Someone"} took over${event.detail ? ` · ${event.detail}` : ""} · auto-reply paused`;
      break;
    case "RESUMED":
      icon = <Play className="size-3.5" aria-hidden />;
      text = `${actor ?? "The system"} resumed auto-reply`;
      break;
    case "CLOSED":
      icon = <Archive className="size-3.5" aria-hidden />;
      text = `${actor ?? "The system"} closed the conversation`;
      break;
    case "REOPENED":
      icon = <ArchiveRestore className="size-3.5" aria-hidden />;
      text = `${actor ?? "The system"} reopened the conversation`;
      break;
    case "STATUS_CHANGED":
      icon = <Tag className="size-3.5" aria-hidden />;
      text = `${actor ?? "The system"} changed the status: ${statusChange(event.detail)}`;
      break;
    case "ASSIGNED":
      icon = <UserRound className="size-3.5" aria-hidden />;
      text = `${actor ?? "The system"} assigned the lead to ${event.detail ?? "someone"}`;
      break;
    case "OPTED_OUT":
      icon = <BellOff className="size-3.5" aria-hidden />;
      text = `Customer opted out${event.detail ? ` · ${event.detail}` : ""}. No more automated replies`;
      tone = "bg-warning-soft text-warning";
      break;
    case "HANDED_BACK":
      icon = <Undo2 className="size-3.5" aria-hidden />;
      text = `${actor ?? "Someone"} handed the chat back · it needs a person`;
      tone = "bg-warning-soft text-warning";
      break;
  }

  return (
    <div className="flex justify-center">
      <p className={`inline-flex max-w-full items-center gap-1.5 rounded-full px-3 py-1 text-center text-xs font-medium ${tone}`}>
        {icon}
        <span>
          {text} · <time dateTime={event.createdAt}>{formatTime(event.createdAt)}</time>
        </span>
      </p>
    </div>
  );
}
