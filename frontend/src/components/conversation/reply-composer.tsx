"use client";

import { useId, useState, type FormEvent, type KeyboardEvent } from "react";
import { Hand, Lock, SendHorizontal, TriangleAlert } from "lucide-react";
import { MAX_MESSAGE_LENGTH } from "@/lib/domain/limits";
import { cn } from "@/lib/cn";
import { Button } from "@/components/ui/button";

interface ReplyComposerProps {
  /** Only the person who took over may send manual replies. */
  enabled: boolean;
  disabledReason: string;
  optedOut: boolean;
  onSend: (body: string) => Promise<boolean>;
  /**
   * Shown in the locked state, where the eye already is when someone wants to
   * reply. Left out when taking over needs a confirmation (from a teammate).
   */
  takeOver?: { label: string; loading: boolean; disabled: boolean; onClick: () => void };
}

const COUNTER_THRESHOLD = MAX_MESSAGE_LENGTH - 500;

export function ReplyComposer({ enabled, disabledReason, optedOut, onSend, takeOver }: ReplyComposerProps) {
  const [body, setBody] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const inputId = useId();
  const errorId = useId();
  const counterId = useId();

  if (!enabled) {
    return (
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-line px-4 py-3 text-sm text-ink-muted">
        <div className="flex min-w-[min(100%,14rem)] flex-1 items-center gap-3">
          <Lock className="size-4 shrink-0" aria-hidden />
          <p className="min-w-0 flex-1">{disabledReason}</p>
        </div>
        {takeOver ? (
          <Button
            variant="primary"
            size="sm"
            onClick={takeOver.onClick}
            loading={takeOver.loading}
            disabled={takeOver.disabled}
            icon={<Hand className="size-4" aria-hidden />}
            className="grow sm:grow-0"
          >
            {takeOver.label}
          </Button>
        ) : null}
      </div>
    );
  }

  const trimmed = body.trim();
  const tooLong = body.length > MAX_MESSAGE_LENGTH;

  async function submit(event?: FormEvent) {
    event?.preventDefault();
    if (!trimmed) {
      setError("Type a message before sending.");
      return;
    }
    if (tooLong) {
      setError(`WhatsApp messages can be at most ${MAX_MESSAGE_LENGTH.toLocaleString()} characters. Shorten it by ${(body.length - MAX_MESSAGE_LENGTH).toLocaleString()}.`);
      return;
    }
    setError(null);
    setSubmitting(true);
    const text = trimmed;
    setBody("");
    // Failures stay visible in the timeline with Retry, so the text isn't lost.
    await onSend(text);
    setSubmitting(false);
  }

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      void submit();
    }
  }

  const describedBy = [error ? errorId : null, body.length > COUNTER_THRESHOLD ? counterId : null]
    .filter(Boolean)
    .join(" ");

  return (
    <form onSubmit={submit} className="space-y-2 border-t border-line p-3 sm:p-4">
      {optedOut ? (
        <p className="flex items-start gap-2 rounded-xl bg-warning-soft px-3 py-2 text-xs text-warning">
          <TriangleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden />
          This customer opted out of messages. Only reply to answer something they asked directly.
        </p>
      ) : null}
      <div className="flex items-end gap-2">
        <label htmlFor={inputId} className="sr-only">
          Reply to customer
        </label>
        <textarea
          id={inputId}
          value={body}
          onChange={(event) => {
            setBody(event.target.value);
            if (error) setError(null);
          }}
          onKeyDown={onKeyDown}
          rows={1}
          placeholder="Write a reply…"
          aria-invalid={error || tooLong ? true : undefined}
          aria-describedby={describedBy || undefined}
          className={cn(
            "field-sizing-content max-h-40 min-h-11 flex-1 resize-none rounded-2xl border border-line bg-surface px-4 py-2.5 text-sm text-ink placeholder:text-ink-subtle",
            "hover:border-line-strong aria-[invalid=true]:border-danger",
          )}
        />
        <Button
          type="submit"
          variant="primary"
          loading={submitting}
          disabled={!trimmed || tooLong}
          className="size-11 px-0"
          aria-label="Send reply"
          icon={submitting ? undefined : <SendHorizontal className="size-5" aria-hidden />}
        />
      </div>
      <div className="flex justify-between gap-3 px-1 text-xs">
        {error ? (
          <p id={errorId} role="alert" className="text-danger-text">
            {error}
          </p>
        ) : (
          <p className="hidden text-ink-subtle md:block">Enter to send · Shift + Enter for a new line</p>
        )}
        {body.length > COUNTER_THRESHOLD ? (
          <p id={counterId} className={cn("ml-auto tabular-nums", tooLong ? "text-danger-text" : "text-ink-subtle")}>
            {body.length.toLocaleString()} / {MAX_MESSAGE_LENGTH.toLocaleString()}
          </p>
        ) : null}
      </div>
    </form>
  );
}
