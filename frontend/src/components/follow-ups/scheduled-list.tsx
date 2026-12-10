"use client";

import { useState } from "react";
import Link from "next/link";
import { CalendarClock, Pencil, X } from "lucide-react";
import { describeError } from "@/lib/api/errors";
import type { CancelReason, ScheduledMessage } from "@/lib/api/types";
import { cn } from "@/lib/cn";
import { useCancelScheduled } from "@/features/follow-ups/use-scheduled";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { ScheduleDialog } from "./schedule-dialog";

const CANCEL_REASON: Record<CancelReason, string> = {
  REPLIED: "they replied",
  OPTED_OUT: "they opted out",
  CONVERTED: "the lead converted",
  LOST: "the lead was lost",
  BY_USER: "cancelled by the team",
  CAP_REACHED: "daily limit reached",
  IGNORED: "3 messages were ignored",
};

function when(iso: string) {
  return new Date(iso).toLocaleString(undefined, { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
}

/** Scheduled follow-ups with edit and cancel. `showLead` links each to its chat. */
export function ScheduledList({ items, canEdit, showLead = false }: { items: ScheduledMessage[]; canEdit: boolean; showLead?: boolean }) {
  const cancel = useCancelScheduled();
  const [editing, setEditing] = useState<ScheduledMessage | null>(null);
  const [cancelling, setCancelling] = useState<ScheduledMessage | null>(null);

  return (
    <>
      <ul className="space-y-2">
        {items.map((s) => {
          const live = s.state === "SCHEDULED";
          return (
            <li key={s.id} className={cn("rounded-2xl bg-surface-2 px-3 py-2.5", !live && "opacity-70")}>
              <div className="flex flex-wrap items-center gap-2">
                <CalendarClock className="size-4 shrink-0 text-ink-muted" aria-hidden />
                <p className="min-w-0 flex-1 text-sm font-medium">
                  {showLead && s.conversationId ? (
                    <Link href={`/conversations/${s.conversationId}`} className="hover:underline">
                      {s.leadName ?? "Lead"}
                    </Link>
                  ) : showLead ? (
                    (s.leadName ?? "Lead")
                  ) : null}
                  {showLead ? " · " : ""}
                  {live ? when(s.sendAt) : s.state === "SENT" ? `Sent ${when(s.sendAt)}` : s.state === "FAILED" ? "Not sent" : "Cancelled"}
                </p>
                {live && canEdit ? (
                  <div className="flex gap-1">
                    <Button variant="ghost" size="sm" aria-label="Edit scheduled message" icon={<Pencil className="size-4" aria-hidden />} onClick={() => setEditing(s)} />
                    <Button variant="ghost" size="sm" aria-label="Cancel scheduled message" icon={<X className="size-4" aria-hidden />} onClick={() => setCancelling(s)} />
                  </div>
                ) : null}
              </div>
              <p className="mt-1 line-clamp-2 text-xs text-ink-muted">{s.text}</p>
              {s.state === "CANCELLED" && s.cancelReason ? <p className="mt-1 text-xs text-ink-subtle">Stopped: {CANCEL_REASON[s.cancelReason]}</p> : null}
            </li>
          );
        })}
      </ul>
      {cancel.error ? (
        <p role="alert" className="text-sm text-danger-text">
          {describeError(cancel.error)}
        </p>
      ) : null}
      {editing ? <ScheduleDialog leadId={editing.leadId} leadName={editing.leadName ?? "this lead"} existing={editing} onClose={() => setEditing(null)} /> : null}
      <ConfirmDialog
        open={cancelling !== null}
        title="Cancel this message?"
        description="It won't be sent. You can schedule a new one any time."
        confirmLabel="Cancel message"
        cancelLabel="Keep it"
        tone="danger"
        loading={cancel.isPending}
        onCancel={() => setCancelling(null)}
        onConfirm={() => cancelling && cancel.mutate(cancelling.id, { onSettled: () => setCancelling(null) })}
      />
    </>
  );
}
