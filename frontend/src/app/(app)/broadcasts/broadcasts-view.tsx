"use client";

import { useId, useState, type FormEvent } from "react";
import { AlertTriangle, Megaphone, Pause, Play, Send } from "lucide-react";
import { describeError, isApiError } from "@/lib/api/errors";
import type { Broadcast, BroadcastState } from "@/lib/api/types";
import { cn } from "@/lib/cn";
import { formatMoney, formatRelativeShort, fromDateTimeLocalValue } from "@/lib/format";
import { useBroadcastEstimate, useBroadcasts, usePauseResume, useSendBroadcast } from "@/features/broadcasts/use-broadcasts";
import { useContactLists } from "@/features/contacts/use-contacts";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Field, fieldDescribedBy, inputClass } from "@/components/ui/field";
import { SectionCard } from "@/components/ui/section-card";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState, ErrorState } from "@/components/ui/states";

const STOP_LINE = "Reply STOP to stop these messages.";
const MAX = 1000;

const STATE: Record<BroadcastState, { label: string; tone: string }> = {
  DRAFT: { label: "Scheduled", tone: "bg-surface-3 text-ink-muted" },
  SENDING: { label: "Sending", tone: "bg-lime-soft text-lime-text" },
  PAUSED: { label: "Paused", tone: "bg-warning-soft text-warning" },
  DONE: { label: "Done", tone: "bg-surface-3 text-ink" },
  FAILED: { label: "Failed", tone: "bg-danger-soft text-danger-text" },
};

/** Broadcasts (PRD v4, Owner + Manager): one message to a list, only to opted-in contacts, at a safe pace. */
export function BroadcastsView() {
  return (
    <div className="reveal-children mx-auto max-w-4xl space-y-6">
      <div className="space-y-1">
        <h1 className="font-display text-2xl font-medium tracking-tight md:text-[1.75rem]">Broadcasts</h1>
        <p className="text-sm text-ink-muted">Send one message to many contacts. Only people who opted in get it, and it goes out slowly to keep your number safe.</p>
      </div>
      <Composer />
      <History />
    </div>
  );
}

function Composer() {
  const lists = useContactLists();
  const send = useSendBroadcast();
  const [name, setName] = useState("");
  const [text, setText] = useState(`Hi! … ${STOP_LINE}`);
  const [listId, setListId] = useState<string>("");
  const [when, setWhen] = useState<"now" | "later">("now");
  const [at, setAt] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [sentName, setSentName] = useState<string | null>(null);
  const ids = { name: useId(), text: useId(), list: useId(), at: useId() };

  const ready = name.trim().length > 0 && text.trim().length > 0;
  const estimate = useBroadcastEstimate(listId || null, ready);
  const e = estimate.data;
  const missingStop = !/stop/i.test(text);
  const fieldError = isApiError(send.error) ? send.error.field : null;
  const scheduledAt = when === "later" ? fromDateTimeLocalValue(at) : null;
  const overLimit = e?.remainingAfterMinor !== null && e?.remainingAfterMinor !== undefined && e.remainingAfterMinor < 0;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!ready || missingStop || (when === "later" && !scheduledAt)) return;
    setConfirming(true);
  };

  const doSend = () =>
    send.mutate(
      { name: name.trim(), text: text.trim(), listId: listId || null, scheduledAt },
      {
        onSuccess: (b) => {
          setSentName(b.name);
          setName("");
          setConfirming(false);
        },
        onError: () => setConfirming(false),
      },
    );

  return (
    <SectionCard title="New broadcast" id="new-broadcast">
      <form onSubmit={submit} className="space-y-4" noValidate>
        <Field id={ids.name} label="Name" hint="Only your team sees this." error={fieldError?.name === "name" ? fieldError.message : undefined}>
          <input id={ids.name} value={name} maxLength={80} onChange={(ev) => setName(ev.target.value)} placeholder="e.g. December promo" className={inputClass} aria-describedby={fieldDescribedBy(ids.name, { hint: "x" })} />
        </Field>

        <Field id={ids.list} label="Send to">
          <select id={ids.list} value={listId} onChange={(ev) => setListId(ev.target.value)} className={inputClass}>
            <option value="">All opted-in contacts</option>
            {lists.data?.map((l) => (
              <option key={l.id} value={l.id}>
                {l.name} ({l.optedInCount} opted in)
              </option>
            ))}
          </select>
        </Field>

        <Field id={ids.text} label="Message" hint={`${text.length}/${MAX}`} error={fieldError?.name === "text" ? fieldError.message : undefined}>
          <textarea id={ids.text} rows={5} maxLength={MAX} value={text} onChange={(ev) => setText(ev.target.value)} className={cn(inputClass, "resize-y")} aria-describedby={fieldDescribedBy(ids.text, { hint: "x" })} />
        </Field>
        {missingStop ? (
          <p className="rounded-xl bg-warning-soft px-3 py-2 text-xs">
            Broadcasts must tell people how to stop.{" "}
            <button type="button" className="font-medium underline" onClick={() => setText((t) => `${t.trim()} ${STOP_LINE}`)}>
              Add &ldquo;{STOP_LINE}&rdquo;
            </button>
          </p>
        ) : null}

        <fieldset className="space-y-2">
          <legend className="text-sm font-medium">When</legend>
          <div className="flex flex-wrap gap-4">
            {(
              [
                ["now", "Send now"],
                ["later", "Schedule"],
              ] as const
            ).map(([v, label]) => (
              <label key={v} className="flex cursor-pointer items-center gap-2 text-sm">
                <input type="radio" name="when" checked={when === v} onChange={() => setWhen(v)} className="size-4 accent-[var(--color-lime-strong)]" />
                {label}
              </label>
            ))}
          </div>
          {when === "later" ? (
            <div>
              <label htmlFor={ids.at} className="sr-only">
                Send at
              </label>
              <input id={ids.at} type="datetime-local" value={at} onChange={(ev) => setAt(ev.target.value)} className={inputClass} />
            </div>
          ) : null}
        </fieldset>

        {ready ? (
          estimate.isPending ? (
            <Skeleton className="h-20 w-full rounded-2xl" />
          ) : e ? (
            <div className="grid gap-3 sm:grid-cols-4">
              <Stat label="Will get it" value={String(e.recipients)} />
              <Stat label="Skipped: no opt-in" value={String(e.skippedNoOptIn)} muted />
              <Stat label="Skipped: opted out" value={String(e.skippedOptedOut)} muted />
              <Stat label={`Cost · about ${Math.max(1, e.durationMinutes)} min`} value={formatMoney(e.costMinor, e.currency)} tone={overLimit ? "bad" : undefined} />
            </div>
          ) : estimate.error ? (
            <p role="alert" className="text-sm text-danger-text">
              {describeError(estimate.error)}
            </p>
          ) : null
        ) : null}
        {overLimit && e ? (
          <p className="flex items-start gap-2 rounded-xl bg-danger-soft px-3 py-2 text-sm text-danger-text">
            <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
            This goes {formatMoney(-(e.remainingAfterMinor ?? 0), e.currency)} over this month&apos;s spending limit.
          </p>
        ) : null}

        {send.error && !fieldError ? (
          <p role="alert" className="text-sm text-danger-text">
            {describeError(send.error)}
          </p>
        ) : null}
        {sentName ? (
          <p role="status" className="text-sm text-lime-text">
            &ldquo;{sentName}&rdquo; {when === "later" ? "is scheduled" : "is sending"}. Progress shows below.
          </p>
        ) : null}

        <Button
          type="submit"
          variant="primary"
          icon={<Send className="size-4" aria-hidden />}
          disabled={!ready || missingStop || !e || e.recipients === 0 || (when === "later" && !scheduledAt)}
        >
          {when === "later" ? "Schedule broadcast" : "Review and send"}
        </Button>
      </form>

      <ConfirmDialog
        open={confirming}
        title={when === "later" ? "Schedule this broadcast?" : "Send this broadcast now?"}
        description={
          e
            ? `${e.recipients} ${e.recipients === 1 ? "person gets" : "people get"} it, for about ${formatMoney(e.costMinor, e.currency)}. You can pause it while it's sending.`
            : ""
        }
        confirmLabel={when === "later" ? "Schedule" : "Send"}
        loading={send.isPending}
        onCancel={() => setConfirming(false)}
        onConfirm={doSend}
      />
    </SectionCard>
  );
}

function Stat({ label, value, muted, tone }: { label: string; value: string; muted?: boolean; tone?: "bad" }) {
  return (
    <div className={cn("rounded-2xl px-3 py-2.5", tone === "bad" ? "bg-danger-soft" : "bg-surface-2")}>
      <p className={cn("font-display text-xl font-medium tabular-nums", muted && "text-ink-muted")}>{value}</p>
      <p className="text-xs text-ink-muted">{label}</p>
    </div>
  );
}

function History() {
  const broadcasts = useBroadcasts();
  const pauseResume = usePauseResume();
  return (
    <SectionCard title="Past broadcasts">
      {broadcasts.isPending ? (
        <Skeleton className="h-28 w-full rounded-2xl" />
      ) : broadcasts.isError ? (
        <ErrorState title="Couldn't load broadcasts" error={broadcasts.error} onRetry={() => void broadcasts.refetch()} />
      ) : broadcasts.data.length === 0 ? (
        <EmptyState
          icon={Megaphone}
          title="No broadcasts yet"
          description="Send one message to a whole contact list. It shows here with sent and replied counts."
          action={
            <Button
              onClick={() => {
                const card = document.getElementById("new-broadcast");
                card?.scrollIntoView({ behavior: "smooth", block: "start" });
                card?.querySelector<HTMLInputElement>("input, textarea")?.focus({ preventScroll: true });
              }}
            >
              Write your first broadcast
            </Button>
          }
        />
      ) : (
        <ul className="space-y-3">
          {broadcasts.data.map((b) => (
            <BroadcastRow
              key={b.id}
              b={b}
              busy={pauseResume.isPending && pauseResume.variables?.id === b.id}
              onToggle={() => pauseResume.mutate({ id: b.id, action: b.state === "SENDING" ? "pause" : "resume" })}
            />
          ))}
        </ul>
      )}
      {pauseResume.error ? (
        <p role="alert" className="text-sm text-danger-text">
          {describeError(pauseResume.error)}
        </p>
      ) : null}
    </SectionCard>
  );
}

function BroadcastRow({ b, busy, onToggle }: { b: Broadcast; busy: boolean; onToggle: () => void }) {
  const c = b.counts;
  const pct = c.total ? Math.round((c.sent / c.total) * 100) : 0;
  const live = b.state === "SENDING" || b.state === "PAUSED";
  return (
    <li className="rounded-2xl bg-surface-2 p-3">
      <div className="flex flex-wrap items-center gap-2">
        <p className="min-w-0 flex-1 text-sm font-medium">{b.name}</p>
        <span className={cn("rounded-full px-2.5 py-0.5 text-xs font-medium", STATE[b.state].tone)}>{STATE[b.state].label}</span>
        {live ? (
          <Button size="sm" variant="ghost" loading={busy} icon={b.state === "SENDING" ? <Pause className="size-4" aria-hidden /> : <Play className="size-4" aria-hidden />} onClick={onToggle}>
            {b.state === "SENDING" ? "Pause" : "Resume"}
          </Button>
        ) : null}
      </div>
      <p className="mt-0.5 text-xs text-ink-muted">
        {b.listName ?? "All opted-in contacts"} ·{" "}
        {b.state === "DRAFT" && b.scheduledAt
          ? `sends ${new Date(b.scheduledAt).toLocaleString(undefined, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}`
          : formatRelativeShort(b.startedAt ?? b.createdAt)}
        {b.createdBy ? ` · by ${b.createdBy.name}` : ""} · {formatMoney(b.costMinor, b.currency)}
      </p>
      {live ? (
        <div className="mt-2 space-y-1">
          <div className="h-2 overflow-hidden rounded-full bg-surface-3" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={`${b.name} progress`}>
            <div className="h-full rounded-full bg-lime transition-all" style={{ width: `${pct}%` }} />
          </div>
          <p className="text-xs text-ink-subtle">
            {c.sent} of {c.total} sent
          </p>
        </div>
      ) : null}
      {b.state === "DONE" || b.state === "FAILED" ? (
        <dl className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs">
          {(
            [
              // Delivered/read receipts aren't reported by the current WhatsApp link, so only show them once they arrive.
              ...(c.delivered || c.read ? ([["Delivered", c.delivered], ["Read", c.read]] as const) : []),
              ["Replied", c.replied],
              ["Failed", c.failed],
            ] as const
          ).map(([k, v]) => (
            <div key={k} className="flex gap-1">
              <dt className="text-ink-muted">{k}</dt>
              <dd className={cn("font-medium tabular-nums", k === "Failed" && v > 0 && "text-danger-text")}>{v}</dd>
            </div>
          ))}
        </dl>
      ) : null}
    </li>
  );
}
