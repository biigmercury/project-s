"use client";

import { useState } from "react";
import { CalendarPlus, OctagonPause } from "lucide-react";
import type { CancelReason, Lead } from "@/lib/api/types";
import { displayLeadName } from "@/lib/format";
import { useWorkspace } from "@/lib/session/session-context";
import { useScheduled } from "@/features/follow-ups/use-scheduled";
import { Button } from "@/components/ui/button";
import { OptInBadge } from "@/components/contacts/opt-in-badge";
import { ScheduleDialog } from "./schedule-dialog";
import { ScheduledList } from "./scheduled-list";

/** Why follow-ups to this lead stopped on their own, in plain words. Team cancels and normal ends aren't shown. */
const STOPPED: Partial<Record<CancelReason, string>> = {
  IGNORED: "Follow-ups stopped: the last 3 went unanswered. They'll start again if the customer replies.",
  CAP_REACHED: "A follow-up was held back: the daily message limit was reached. It wasn't sent.",
  OPTED_OUT: "Follow-ups stopped: this customer opted out.",
};

/** Lead details: opt-in status and this lead's scheduled follow-up messages. */
export function LeadScheduled({ lead }: { lead: Lead }) {
  const { can } = useWorkspace();
  const scheduled = useScheduled({ leadId: lead.id });
  const [open, setOpen] = useState(false);
  const canSchedule = can("followup:schedule");
  const blocked = lead.optIn === "OPTED_OUT" || lead.status === "CONVERTED" || lead.status === "LOST";
  // Upcoming, plus the five most recent sent or stopped ones.
  // The API lists soonest first; past items read newest first.
  const past = [...(scheduled.data?.filter((s) => s.state !== "SCHEDULED") ?? [])].sort((x, y) => y.sendAt.localeCompare(x.sendAt));
  const upcoming = scheduled.data?.some((s) => s.state === "SCHEDULED") ?? false;
  const lastStopped = past[0];
  const stoppedText = !upcoming && lastStopped?.cancelReason ? STOPPED[lastStopped.cancelReason] : undefined;
  const items = [...(scheduled.data?.filter((s) => s.state === "SCHEDULED") ?? []), ...past.slice(0, 5)];

  return (
    <section className="mt-6 space-y-3 border-t border-line pt-5" aria-labelledby="scheduled-heading">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 id="scheduled-heading" className="text-sm font-medium">
          Scheduled messages
        </h3>
        {lead.optIn ? <OptInBadge status={lead.optIn} /> : null}
      </div>
      {stoppedText ? (
        <p role="status" className="flex items-start gap-2 rounded-2xl bg-warning-soft px-3 py-2.5 text-xs">
          <OctagonPause className="mt-0.5 size-4 shrink-0" aria-hidden />
          {stoppedText}
        </p>
      ) : null}
      {items.length ? <ScheduledList items={items} canEdit={canSchedule} /> : <p className="text-xs text-ink-muted">Nothing scheduled.</p>}
      {canSchedule ? (
        <Button
          size="sm"
          icon={<CalendarPlus className="size-4" aria-hidden />}
          disabled={blocked || lead.optIn === "UNKNOWN"}
          onClick={() => setOpen(true)}
          title={blocked ? "Follow-ups stop once a lead opts out, converts or is lost." : lead.optIn === "UNKNOWN" ? "This contact hasn't opted in." : undefined}
        >
          Schedule a follow-up
        </Button>
      ) : null}
      {lead.optIn === "UNKNOWN" && canSchedule ? <p className="text-xs text-ink-subtle">This contact hasn&apos;t opted in, so follow-ups can&apos;t be sent.</p> : null}
      {open ? <ScheduleDialog leadId={lead.id} leadName={displayLeadName(lead)} onClose={() => setOpen(false)} /> : null}
    </section>
  );
}
