import { RotateCw, Smartphone, Trash2, UserRound, Zap } from "lucide-react";
import type { TimelineMessage } from "@/lib/api/types";
import type { OutboxItem } from "@/features/conversations/use-conversation";
import { formatFull, formatTime } from "@/lib/format";
import { cn } from "@/lib/cn";
import { DeliveryStateIndicator } from "./delivery-state";
import { WhatsAppText } from "./whatsapp-text";

interface MessageBubbleProps {
  message: TimelineMessage;
  currentUserId: string;
  /** Shown for failed messages the current user is allowed to resend. */
  onRetry?: () => void;
  retrying?: boolean;
}

export function MessageBubble({ message, currentUserId, onRetry, retrying }: MessageBubbleProps) {
  const inbound = message.direction === "INBOUND";
  const auto = message.senderType === "AUTOMATION";
  const failed = message.sendState === "FAILED";
  // Staff who reply in the WhatsApp phone app show up as USER with no sender.
  const fromPhone = message.senderType === "USER" && !message.sender;
  const authorLabel = inbound
    ? null
    : auto
      ? "Auto-reply"
      : fromPhone
        ? "Sent from the WhatsApp app"
        : message.sender?.id === currentUserId
          ? "You"
          : (message.sender?.name ?? "Team");
  const AuthorIcon = auto ? Zap : fromPhone ? Smartphone : UserRound;

  return (
    <div className={cn("flex", inbound ? "justify-start" : "justify-end")}>
      <div className={cn("flex max-w-[85%] flex-col gap-1 sm:max-w-[70%]", inbound ? "items-start" : "items-end")}>
        {authorLabel ? (
          <span className="inline-flex items-center gap-1 px-1 text-xs text-ink-subtle">
            <AuthorIcon className="size-3" aria-hidden />
            {authorLabel}
          </span>
        ) : null}
        <div
          className={cn(
            "rounded-2xl px-3.5 py-2 text-[13.5px] leading-relaxed break-words whitespace-pre-wrap",
            inbound && "rounded-bl-md bg-surface-3 text-ink",
            // Auto-replies in soft lime (brand), team replies in black, customers in grey.
            !inbound && auto && "rounded-br-md bg-lime-soft text-ink ring-1 ring-inset ring-lime-strong/30",
            !inbound && !auto && "rounded-br-md bg-ink text-canvas",
            failed && "ring-2 ring-danger",
          )}
        >
          <span className="sr-only">
            {inbound ? "Customer said: " : `${authorLabel} replied: `}
          </span>
          <WhatsAppText text={message.text} />
          {message.messageType !== "text" ? (
            <span className="mt-1 block text-xs italic opacity-70">
              {message.messageType} message: only text is supported for now
            </span>
          ) : null}
        </div>
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 px-1 text-xs text-ink-subtle">
          <time dateTime={message.createdAt} title={formatFull(message.createdAt)}>
            {formatTime(message.createdAt)}
          </time>
          {!inbound ? <DeliveryStateIndicator state={message.sendState} /> : null}
        </div>
        {failed ? (
          <div className="flex flex-col items-end gap-1 px-1 text-right">
            {message.error ? <p className="text-xs text-danger-text">{message.error}</p> : null}
            {onRetry ? (
              <button
                type="button"
                onClick={onRetry}
                disabled={retrying}
                className="inline-flex items-center gap-1 rounded-full px-2 py-1 text-xs font-medium text-ink hover:bg-surface-3 disabled:opacity-50"
              >
                <RotateCw className={cn("size-3.5", retrying && "animate-spin")} aria-hidden />
                Retry sending
              </button>
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  );
}

/** A manual reply the server hasn't accepted yet (sending, or failed to reach the server). */
export function OutboxBubble({
  item,
  onRetry,
  onDiscard,
}: {
  item: OutboxItem;
  onRetry: () => void;
  onDiscard: () => void;
}) {
  const failed = item.state === "failed";
  return (
    <div className="flex justify-end">
      <div className="flex max-w-[85%] flex-col items-end gap-1 sm:max-w-[70%]">
        <span className="inline-flex items-center gap-1 px-1 text-xs text-ink-subtle">
          <UserRound className="size-3" aria-hidden />
          You
        </span>
        <div
          className={cn(
            "rounded-2xl rounded-br-md bg-ink px-3.5 py-2 text-[13.5px] leading-relaxed break-words whitespace-pre-wrap text-canvas",
            failed ? "ring-2 ring-danger" : "opacity-70",
          )}
        >
          {item.body}
        </div>
        <div className="px-1 text-xs text-ink-subtle">
          <DeliveryStateIndicator state={failed ? "FAILED_LOCAL" : "SENDING_LOCAL"} />
        </div>
        {failed ? (
          <div className="flex flex-col items-end gap-1 px-1 text-right">
            {item.error ? <p className="text-xs text-danger-text">{item.error}</p> : null}
            <div className="flex gap-1">
              <button
                type="button"
                onClick={onRetry}
                className="inline-flex items-center gap-1 rounded-full px-2 py-1 text-xs font-medium text-ink hover:bg-surface-3"
              >
                <RotateCw className="size-3.5" aria-hidden />
                Retry
              </button>
              <button
                type="button"
                onClick={onDiscard}
                className="inline-flex items-center gap-1 rounded-full px-2 py-1 text-xs font-medium text-ink-muted hover:bg-surface-3 hover:text-ink"
              >
                <Trash2 className="size-3.5" aria-hidden />
                Discard
              </button>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}
