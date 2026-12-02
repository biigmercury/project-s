import type { UpdateLeadInput } from "@/lib/api/contract";
import type { Lead, LeadStatus } from "@/lib/api/types";
import { fromDateTimeLocalValue, toDateTimeLocalValue } from "@/lib/format";

/** The lead panel's editable fields, as form values. */
export interface LeadDraft {
  name: string;
  source: string;
  status: LeadStatus;
  assigneeId: string;
  followUpDueAt: string; // datetime-local value
  notes: string;
}

export function draftFromLead(lead: Lead): LeadDraft {
  return {
    name: lead.name ?? "",
    source: lead.source ?? "",
    status: lead.status,
    assigneeId: lead.assignee?.id ?? "",
    followUpDueAt: toDateTimeLocalValue(lead.followUpDueAt),
    notes: lead.notes ?? "",
  };
}

/** The API has no updatedAt on leads, so the editable fields themselves are the version. */
export const draftVersion = (draft: LeadDraft) => JSON.stringify(draft);

/**
 * The fields the user changed, compared with the values the form started from (`base`),
 * not with the latest server copy. Comparing with the server copy made a server-side change
 * (e.g. the backend moving a lead from New to Engaged) look like an unsaved user edit, and
 * saving then sent the stale value back. Only these fields are sent, so a teammate's or the
 * system's change to another field is never overwritten.
 */
export function draftChanges(draft: LeadDraft, base: LeadDraft): UpdateLeadInput {
  const input: UpdateLeadInput = {};
  if (draft.name.trim() !== base.name.trim()) input.name = draft.name.trim() || null;
  if (draft.source.trim() !== base.source.trim()) input.source = draft.source.trim() || null;
  if (draft.status !== base.status) input.status = draft.status;
  if (draft.assigneeId !== base.assigneeId) input.assigneeId = draft.assigneeId || null;
  if (draft.followUpDueAt !== base.followUpDueAt) input.followUpDueAt = fromDateTimeLocalValue(draft.followUpDueAt);
  if (draft.notes !== base.notes) input.notes = draft.notes.trim() ? draft.notes : null;
  return input;
}
