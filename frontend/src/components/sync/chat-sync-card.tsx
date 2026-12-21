"use client";

import { useId, useState } from "react";
import Link from "next/link";
import { Bot, CheckCircle2, Info, ListChecks, Loader2, RefreshCw, ShieldCheck } from "lucide-react";
import { describeError } from "@/lib/api/errors";
import type { LeadStatus, SortMode, SyncStatus } from "@/lib/api/types";
import { LEAD_STATUS_LABEL, LEAD_STATUSES } from "@/lib/domain/lead-status";
import { formatPhone, formatRelativeShort } from "@/lib/format";
import { cn } from "@/lib/cn";
import { useCancelSync, useResolveReview, useReview, useStartSync, useSync } from "@/features/sync/use-sync";
import { useWhatsApp } from "@/features/settings/use-settings";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { SectionCard } from "@/components/ui/section-card";
import { Skeleton } from "@/components/ui/skeleton";

/**
 * Chat sync (PRD v4): bring existing WhatsApp chats in, then sort them into
 * statuses by hand or automatically. Automatic sorting reads recent messages,
 * so it needs the owner's consent first. Low-confidence chats go to "Needs review".
 */
export function ChatSyncCard({ canManage }: { canManage: boolean }) {
  const sync = useSync();
  const wa = useWhatsApp();
  const [choosing, setChoosing] = useState(false);
  const s = sync.data;
  const running = s?.status === "SYNCING" || s?.status === "SORTING";
  const connected = wa.data?.status === "CONNECTED";
  const cancel = useCancelSync();
  // The number is unlinked on purpose at the start of a sync; it needs one more scan.
  const waitingForScan = s?.status === "SYNCING" && !connected;

  return (
    <SectionCard
      id="chat-sync"
      title="Chat sync and sorting"
      description="Bring in the chats already on your WhatsApp number and sort them into New, Engaged, Converted and so on."
    >
      {!s ? (
        <Skeleton className="h-20 w-full rounded-2xl" />
      ) : (
        <div className="space-y-4">
          {s.status === "NOT_STARTED" ? (
            <p className="text-sm text-ink-muted">Not synced yet. Only recent chats that your phone shares come in; older contacts can be imported from a file.</p>
          ) : waitingForScan ? (
            <div role="status" className="space-y-2 rounded-2xl bg-warning-soft px-3 py-3 text-sm">
              <p className="font-medium">One more step: link your number again</p>
              <p className="text-ink-muted">
                To bring in your chats, your number was unlinked on purpose. Scan the QR code (or link with your phone number) in the WhatsApp connection card above. Your chats come in right after.
              </p>
            </div>
          ) : running ? (
            <SyncProgress status={s.status} chatsFound={s.chatsFound} chatsSorted={s.chatsSorted} />
          ) : s.status === "FAILED" ? (
            <p role="alert" className="text-sm text-danger-text">
              The last sync didn&apos;t finish. Try again.
            </p>
          ) : (
            <div className="grid gap-3 sm:grid-cols-3">
              <Stat label="Chats found" value={s.chatsFound} />
              <Stat label={s.sortMode === "AUTOMATIC" ? "Sorted automatically" : "Ready to sort"} value={s.sortMode === "AUTOMATIC" ? s.chatsSorted : s.chatsFound} />
              <Stat label="Needs review" value={s.needsReview} tone={s.needsReview ? "warn" : undefined} />
            </div>
          )}

          {s.finishedAt ? (
            <p className="text-xs text-ink-subtle">
              Last synced {formatRelativeShort(s.finishedAt)} · {s.sortMode === "AUTOMATIC" ? "sorted automatically" : "sorting by hand"}
              {s.consentAt ? ` · reading agreed ${formatRelativeShort(s.consentAt)}` : ""}
            </p>
          ) : null}

          {s.needsReview > 0 && !running ? <ReviewList /> : null}

          {canManage ? (
            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant={s.status === "NOT_STARTED" ? "primary" : "secondary"}
                size="sm"
                icon={<RefreshCw className="size-4" aria-hidden />}
                disabled={running}
                onClick={() => setChoosing(true)}
              >
                {s.status === "NOT_STARTED" ? "Sync my chats" : "Sync again"}
              </Button>
              {running ? (
                <Button variant="ghost" size="sm" loading={cancel.isPending} onClick={() => cancel.mutate()}>
                  Cancel sync
                </Button>
              ) : null}
            </div>
          ) : null}
        </div>
      )}
      {choosing ? <SortChoice connected={connected} onClose={() => setChoosing(false)} /> : null}
    </SectionCard>
  );
}

function Stat({ label, value, tone }: { label: string; value: number; tone?: "warn" }) {
  return (
    <div className={cn("rounded-2xl px-3 py-2.5", tone === "warn" ? "bg-warning-soft" : "bg-surface-2")}>
      <p className="font-display text-xl font-medium tabular-nums">{value}</p>
      <p className="text-xs text-ink-muted">{label}</p>
    </div>
  );
}

/**
 * Live progress while a sync runs. Importing has no known total (WhatsApp is
 * still handing chats over), so that phase shows an indeterminate bar with the
 * running count; sorting has a real percentage (chatsSorted / chatsFound).
 */
function SyncProgress({ status, chatsFound, chatsSorted }: { status: SyncStatus; chatsFound: number; chatsSorted: number }) {
  const sorting = status === "SORTING";
  const pct = sorting && chatsFound > 0 ? Math.min(100, Math.round((chatsSorted / chatsFound) * 100)) : null;
  return (
    <div role="status" aria-live="polite" className="space-y-2.5 rounded-2xl bg-surface-2 px-3 py-3">
      <div className="flex items-center gap-3 text-sm">
        <Loader2 className="size-4 shrink-0 animate-spin text-ink-muted" aria-hidden />
        <span className="shimmer-text font-medium">{sorting ? "Sorting your chats…" : "Bringing in your chats…"}</span>
        {pct !== null ? <span className="ml-auto font-medium tabular-nums text-ink">{pct}%</span> : null}
      </div>
      <div
        className="h-2 w-full overflow-hidden rounded-full bg-surface-3"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={pct ?? undefined}
        aria-label={sorting ? "Sorting progress" : "Importing chats"}
      >
        {pct !== null ? (
          <div className="h-full rounded-full bg-lime transition-[width] duration-500 ease-out" style={{ width: `${pct}%` }} />
        ) : (
          <div className="h-full w-2/5 rounded-full bg-lime [animation:progress-slide_1.3s_ease-in-out_infinite]" />
        )}
      </div>
      <p className="text-xs text-ink-muted">
        {sorting
          ? `${chatsSorted} of ${chatsFound} chats sorted`
          : chatsFound > 0
            ? `${chatsFound} ${chatsFound === 1 ? "chat" : "chats"} found so far…`
            : "Finding your chats…"}
      </p>
      <p className="flex items-center gap-1.5 text-xs text-ink-subtle">
        <Info className="size-3.5 shrink-0" aria-hidden />
        Keep this app and WhatsApp open until it reaches 100%.
      </p>
    </div>
  );
}

function SortChoice({ onClose, connected }: { onClose: () => void; connected: boolean }) {
  const start = useStartSync();
  const [mode, setMode] = useState<SortMode>("AUTOMATIC");
  const [consent, setConsent] = useState(false);
  const consentId = useId();
  const blocked = mode === "AUTOMATIC" && !consent;

  return (
    <Modal
      open
      title="How should we sort your chats?"
      description="You can change a lead's status any time afterwards."
      onClose={onClose}
      busy={start.isPending}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={start.isPending}>
            Cancel
          </Button>
          <Button variant="primary" loading={start.isPending} disabled={blocked} onClick={() => start.mutate({ sortMode: mode, consent }, { onSuccess: onClose })}>
            Start sync
          </Button>
        </>
      }
    >
      <p className="mb-3 rounded-2xl bg-warning-soft p-3 text-sm text-warning">
        {connected
          ? "WhatsApp only shares old chats when a phone is linked, so starting a sync unlinks your number and shows a new QR code. Have the business phone ready to scan it (Settings, WhatsApp). Each chat brings its last 10 messages."
          : "Your number isn't linked yet. After you start, scan the QR code (or link with your phone number) in the WhatsApp connection card, and your chats come in on that one scan. Each chat brings its last 10 messages."}
      </p>
      <div className="space-y-3" role="radiogroup" aria-label="Sorting">
        <Choice
          selected={mode === "AUTOMATIC"}
          onSelect={() => setMode("AUTOMATIC")}
          icon={<Bot className="size-4" aria-hidden />}
          title="Sort automatically"
          body="We read each chat's recent messages and pick a status. Chats we're unsure about go to Needs review for you to check. Best for large numbers of chats."
        />
        <Choice
          selected={mode === "MANUAL"}
          onSelect={() => setMode("MANUAL")}
          icon={<ListChecks className="size-4" aria-hidden />}
          title="Sort by hand"
          body="Every chat comes in as New and your team sets the status. Nothing is read automatically."
        />
        {mode === "AUTOMATIC" ? (
          <label htmlFor={consentId} className="flex cursor-pointer items-start gap-3 rounded-2xl border border-line p-3 text-sm">
            <input id={consentId} type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-0.5 size-4 shrink-0 accent-[var(--color-lime-strong)]" />
            <span>
              <span className="flex items-center gap-1.5 font-medium">
                <ShieldCheck className="size-4 text-lime-text" aria-hidden />I agree to recent chats being read to sort them
              </span>
              <span className="block text-xs text-ink-muted">
                Only the last messages of each chat are read, only to pick a status. Nothing is sent to customers, and messages aren&apos;t used for anything else.
              </span>
            </span>
          </label>
        ) : null}
        {start.error ? (
          <p role="alert" className="text-sm text-danger-text">
            {describeError(start.error)}
          </p>
        ) : null}
      </div>
    </Modal>
  );
}

function Choice({ selected, onSelect, icon, title, body }: { selected: boolean; onSelect: () => void; icon: React.ReactNode; title: string; body: string }) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      onClick={onSelect}
      className={cn(
        "flex w-full items-start gap-3 rounded-2xl border p-3 text-left transition-colors",
        selected ? "border-lime-strong bg-lime-soft/50" : "border-line hover:bg-surface",
      )}
    >
      <span className={cn("mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full", selected ? "bg-lime text-on-lime" : "bg-surface-3 text-ink-muted")}>{icon}</span>
      <span>
        <span className="block text-sm font-medium">{title}</span>
        <span className="block text-xs text-ink-muted">{body}</span>
      </span>
      {selected ? <CheckCircle2 className="ml-auto size-5 shrink-0 text-lime-text" aria-hidden /> : null}
    </button>
  );
}

/** Low-confidence chats: confirm the suggested status (one by one or all at once) or pick another. */
function ReviewList() {
  const review = useReview();
  const resolve = useResolveReview();
  const [picks, setPicks] = useState<Record<string, LeadStatus>>({});
  const [confirmingAll, setConfirmingAll] = useState(false);
  if (!review.data?.length) return null;
  const items = review.data;
  const statusFor = (r: (typeof items)[number]) => picks[r.leadId] ?? r.suggestedStatus;

  // No bulk endpoint, so confirm each in turn; stop on the first error so the rest can be retried.
  async function confirmAll() {
    setConfirmingAll(true);
    try {
      for (const r of items) await resolve.mutateAsync({ leadId: r.leadId, status: statusFor(r) });
    } catch {
      // The error shows below; the ones already confirmed have left the list.
    } finally {
      setConfirmingAll(false);
    }
  }

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-sm font-medium">Needs review</h3>
        {items.length > 1 ? (
          <Button size="sm" variant="ghost" loading={confirmingAll} onClick={confirmAll}>
            Confirm all ({items.length})
          </Button>
        ) : null}
      </div>
      <ul className="space-y-2">
        {items.map((r) => (
          <ReviewRow
            key={r.leadId}
            item={r}
            status={statusFor(r)}
            onStatusChange={(status) => setPicks((p) => ({ ...p, [r.leadId]: status }))}
            saving={confirmingAll || (resolve.isPending && resolve.variables?.leadId === r.leadId)}
            onConfirm={() => resolve.mutate({ leadId: r.leadId, status: statusFor(r) })}
          />
        ))}
      </ul>
      {resolve.error ? (
        <p role="alert" className="text-sm text-danger-text">
          {describeError(resolve.error)}
        </p>
      ) : null}
    </div>
  );
}

function ReviewRow({
  item,
  status,
  onStatusChange,
  saving,
  onConfirm,
}: {
  item: { leadId: string; conversationId: string; name: string | null; phone: string; suggestedStatus: LeadStatus; confidence: number; lastMessage: string };
  status: LeadStatus;
  onStatusChange: (status: LeadStatus) => void;
  saving: boolean;
  onConfirm: () => void;
}) {
  const selectId = useId();
  return (
    <li className="flex flex-wrap items-center gap-3 rounded-2xl bg-surface-2 px-3 py-2.5">
      <div className="min-w-[min(100%,12rem)] flex-1">
        <Link href={`/conversations/${item.conversationId}`} className="text-sm font-medium hover:underline">
          {item.name ?? formatPhone(item.phone)}
        </Link>
        <p className="truncate text-xs text-ink-muted">“{item.lastMessage}”</p>
        <p className="text-xs text-ink-subtle">
          Suggested {LEAD_STATUS_LABEL[item.suggestedStatus]} · {Math.round(item.confidence * 100)}% sure
        </p>
      </div>
      <label htmlFor={selectId} className="sr-only">
        Status for {item.name ?? item.phone}
      </label>
      <select id={selectId} value={status} onChange={(e) => onStatusChange(e.target.value as LeadStatus)} disabled={saving} className="h-9 rounded-full border border-line bg-surface px-3 text-sm pointer-coarse:text-base">
        {LEAD_STATUSES.map((s) => (
          <option key={s} value={s}>
            {LEAD_STATUS_LABEL[s]}
          </option>
        ))}
      </select>
      <Button size="sm" variant="primary" loading={saving} onClick={onConfirm}>
        Confirm
      </Button>
    </li>
  );
}
