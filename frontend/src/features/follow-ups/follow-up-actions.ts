import type { UpdateLeadInput } from "@/lib/api/contract";
import type { Lead } from "@/lib/api/types";

/**
 * Row actions in the follow-up queue, as lead updates. Each returns the change
 * and the update that undoes it.
 *
 * ASSUMPTION (docs/api-contract.md §7): "Done" clears the due date. A lead in
 * the Follow-up status needs a due date, so it moves back to Engaged.
 */
export function markFollowUpDone(lead: Lead): { change: UpdateLeadInput; undo: UpdateLeadInput } {
  const change: UpdateLeadInput = { followUpDueAt: null };
  const undo: UpdateLeadInput = { followUpDueAt: lead.followUpDueAt };
  if (lead.status === "FOLLOW_UP") {
    change.status = "ENGAGED";
    undo.status = "FOLLOW_UP";
  }
  return { change, undo };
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
