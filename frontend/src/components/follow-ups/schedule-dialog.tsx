"use client";

import { useId, useState, type FormEvent } from "react";
import { describeError, isApiError } from "@/lib/api/errors";
import type { ScheduledMessage } from "@/lib/api/types";
import { cn } from "@/lib/cn";
import { useScheduleMessage, useUpdateScheduled } from "@/features/follow-ups/use-scheduled";
import { Button } from "@/components/ui/button";
import { Field, fieldDescribedBy, inputClass } from "@/components/ui/field";
import { Modal } from "@/components/ui/modal";

const STOP_LINE = "Reply STOP to stop these messages.";
const MAX = 1000;

type When = "3d" | "1w" | "2w" | "custom";
const PRESETS: { key: Exclude<When, "custom">; label: string; days: number }[] = [
  { key: "3d", label: "In 3 days", days: 3 },
  { key: "1w", label: "In 1 week", days: 7 },
  { key: "2w", label: "In 2 weeks", days: 14 },
];

function morningIn(days: number): Date {
  const d = new Date();
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + days, 9, 0, 0, 0);
}

/** <input type="datetime-local"> wants local time without a zone. */
function toLocalInput(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/**
 * Schedule (or edit) a follow-up message for one lead. It's sent automatically
 * at that time unless the customer replies, opts out, or the lead is closed as
 * Converted or Lost first.
 */
export function ScheduleDialog({
  leadId,
  leadName,
  existing,
  onClose,
}: {
  leadId: string;
  leadName: string;
  existing?: ScheduledMessage;
  onClose: () => void;
}) {
  const schedule = useScheduleMessage();
  const update = useUpdateScheduled();
  const mutation = existing ? update : schedule;
  const [when, setWhen] = useState<When>(existing ? "custom" : "3d");
  const [custom, setCustom] = useState(() => toLocalInput(existing ? new Date(existing.sendAt) : morningIn(1)));
  const [text, setText] = useState(
    existing?.text ?? `Hi ${leadName.split(" ")[0]}, just checking in on what you asked about. Let me know if you have any questions. ${STOP_LINE}`,
  );
  const ids = { text: useId(), when: useId() };
  const fieldError = isApiError(mutation.error) ? mutation.error.field : null;

  const sendAt = when === "custom" ? new Date(custom) : morningIn(PRESETS.find((p) => p.key === when)!.days);
  const missingStop = !/stop/i.test(text);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (Number.isNaN(sendAt.getTime())) return;
    const input = { text: text.trim(), sendAt: sendAt.toISOString() };
    if (existing) update.mutate({ id: existing.id, ...input }, { onSuccess: onClose });
    else schedule.mutate({ leadId, ...input }, { onSuccess: onClose });
  };

  return (
    <Modal
      open
      title={existing ? "Edit scheduled message" : `Schedule a follow-up to ${leadName}`}
      description="Sent automatically at that time, from your WhatsApp number."
      onClose={onClose}
      busy={mutation.isPending}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={mutation.isPending}>
            Cancel
          </Button>
          <Button variant="primary" type="submit" form="schedule-form" loading={mutation.isPending} disabled={!text.trim()}>
            {existing ? "Save" : "Schedule"}
          </Button>
        </>
      }
    >
      <form id="schedule-form" onSubmit={submit} className="space-y-4" noValidate>
        <fieldset className="space-y-2">
          <legend className="text-sm font-medium">When</legend>
          <div className="flex flex-wrap gap-2">
            {[...PRESETS, { key: "custom" as const, label: "Pick a date" }].map((p) => (
              <button
                key={p.key}
                type="button"
                aria-pressed={when === p.key}
                onClick={() => setWhen(p.key)}
                className={cn(
                  "h-9 rounded-full px-3.5 text-sm font-medium transition-colors",
                  when === p.key ? "bg-ink text-canvas" : "bg-surface-3 text-ink-muted hover:text-ink",
                )}
              >
                {p.label}
              </button>
            ))}
          </div>
          {when === "custom" ? (
            <div>
              <label htmlFor={ids.when} className="sr-only">
                Date and time
              </label>
              <input id={ids.when} type="datetime-local" value={custom} onChange={(e) => setCustom(e.target.value)} className={inputClass} />
            </div>
          ) : null}
          <p className="text-xs text-ink-muted">
            Sends{" "}
            {Number.isNaN(sendAt.getTime())
              ? "…"
              : sendAt.toLocaleString(undefined, { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}
            .
          </p>
          {fieldError?.name === "sendAt" ? <p className="text-sm text-danger-text">{fieldError.message}</p> : null}
        </fieldset>

        <Field
          id={ids.text}
          label="Message"
          hint={`${text.length}/${MAX}`}
          error={fieldError?.name === "text" ? fieldError.message : undefined}
        >
          <textarea
            id={ids.text}
            rows={5}
            maxLength={MAX}
            value={text}
            onChange={(e) => setText(e.target.value)}
            aria-describedby={fieldDescribedBy(ids.text, { hint: "x" })}
            className={cn(inputClass, "resize-y")}
          />
        </Field>
        {missingStop ? (
          <p className="rounded-xl bg-warning-soft px-3 py-2 text-xs">
            Add a line telling them how to stop, like &ldquo;{STOP_LINE}&rdquo;{" "}
            <button type="button" className="font-medium underline" onClick={() => setText((t) => `${t.trim()} ${STOP_LINE}`)}>
              Add it
            </button>
          </p>
        ) : null}

        <ul className="space-y-1 rounded-2xl bg-surface p-3 text-xs text-ink-muted">
          <li>Cancelled automatically if they reply, opt out, or the lead is set to Converted or Lost.</li>
          <li>Only sent to contacts who opted in.</li>
          <li>Counts towards the daily limit on automated messages, which protects your number.</li>
        </ul>

        {mutation.error && !fieldError ? (
          <p role="alert" className="text-sm text-danger-text">
            {describeError(mutation.error)}
          </p>
        ) : null}
      </form>
    </Modal>
  );
}
