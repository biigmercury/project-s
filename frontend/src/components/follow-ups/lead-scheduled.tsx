"use client";

import { useState } from "react";
import { CalendarPlus } from "lucide-react";
import type { Lead } from "@/lib/api/types";
import { displayLeadName } from "@/lib/format";
import { useWorkspace } from "@/lib/session/session-context";
import { useScheduled } from "@/features/follow-ups/use-scheduled";
import { Button } from "@/components/ui/button";
import { OptInBadge } from "@/components/contacts/opt-in-badge";
import { ScheduleDialog } from "./schedule-dialog";
import { ScheduledList } from "./scheduled-list";

/** Lead details: opt-in status and this lead's scheduled follow-up messages. */
export function LeadScheduled({ lead }: { lead: Lead }) {
  const { can } = useWorkspace();
  const scheduled = useScheduled({ leadId: lead.id });
  const [open, setOpen] = useState(false);
  const canSchedule = can("followup:schedule");
  const blocked = lead.optIn === "OPTED_OUT" || lead.status === "CONVERTED" || lead.status === "LOST";
  // Upcoming, plus the five most recent sent or stopped ones.
  const items = [...(scheduled.data?.filter((s) => s.state === "SCHEDULED") ?? []), ...(scheduled.data?.filter((s) => s.state !== "SCHEDULED").slice(0, 5) ?? [])];

  return (
    <section className="mt-6 space-y-3 border-t border-line pt-5" aria-labelledby="scheduled-heading">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 id="scheduled-heading" className="text-sm font-medium">
          Scheduled messages
        </h3>
        {lead.optIn ? <OptInBadge status={lead.optIn} /> : null}
      </div>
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
