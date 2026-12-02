import type { UpdateLeadInput } from "@/lib/api/contract";
import type { Lead } from "@/lib/api/types";

/**
 * Row actions in the follow-up queue, as lead updates. Each returns the change
 * and the update that undoes it.
 *
 * ASSUMPTION (docs/api-contract.md): "Done" moves the lead back to Engaged; the
 * backend clears the due date when a lead leaves Follow-up.
 */
export function markFollowUpDone(lead: Lead): { change: UpdateLeadInput; undo: UpdateLeadInput } {
  return {
    change: { status: "ENGAGED" },
    undo: { status: "FOLLOW_UP", followUpDueAt: lead.followUpDueAt },
  };
}

const DAY_MS = 24 * 60 * 60 * 1000;

/** Pushes the due date back a day, counting from now if it's already overdue. */
export function snoozeFollowUp(lead: Lead, now: Date = new Date()): { change: UpdateLeadInput; undo: UpdateLeadInput } {
  const due = lead.followUpDueAt ? new Date(lead.followUpDueAt).getTime() : now.getTime();
  const next = new Date(Math.max(due, now.getTime()) + DAY_MS);
  return {
    change: { followUpDueAt: next.toISOString() },
    undo: { followUpDueAt: lead.followUpDueAt },
  };
}
