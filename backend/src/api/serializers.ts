import type { Conversation, Lead } from "../generated/prisma/client.js";

type UserRef = { id: string; name: string } | null;
export type LeadWithRefs = Lead & { assignee: UserRef; statusSetBy: UserRef };
export type ConversationWithLead = Conversation & { lead: LeadWithRefs; takenOverBy: UserRef };

/**
 * The single state label a card or header shows, in priority order:
 * needs a person > person handling > closed > converted > lost/opted-out > auto-replying.
 */
export function displayState(c: Pick<Conversation, "mode" | "closedAt"> & { lead: Pick<Lead, "status"> }) {
  if (c.mode === "NEEDS_PERSON") return "NEEDS_PERSON" as const;
  if (c.mode === "HUMAN") return "PERSON_HANDLING" as const;
  if (c.closedAt) return "CLOSED" as const;
  if (c.lead.status === "CONVERTED") return "CONVERTED" as const;
  if (c.lead.status === "LOST" || c.lead.status === "OPTED_OUT") return "LOST" as const;
  return "AUTO_REPLYING" as const;
}

export type FollowUpState = "NONE" | "DUE_LATER" | "DUE_TODAY" | "DUE_TOMORROW" | "OVERDUE";

export function followUpState(due: Date | null, now = new Date()): FollowUpState {
  if (!due) return "NONE";
  const startOfToday = new Date(now);
  startOfToday.setHours(0, 0, 0, 0);
  const day = 86_400_000;
  // Follow-ups are due on a day, so they only become overdue once that day has passed.
  if (due < startOfToday) return "OVERDUE";
  if (due.getTime() < startOfToday.getTime() + day) return "DUE_TODAY";
  if (due.getTime() < startOfToday.getTime() + 2 * day) return "DUE_TOMORROW";
  return "DUE_LATER";
}

export function serializeLead(l: LeadWithRefs) {
  return {
    id: l.id,
    name: l.name,
    profileName: l.profileName,
    displayName: l.name ?? l.profileName ?? l.phone ?? null,
    phone: l.phone,
    source: l.source,
    status: l.status,
    statusSetBy: l.statusSetBy,
    statusSetByAutomation: l.statusSetByAutomation,
    statusSetAt: l.statusSetAt,
    assignee: l.assignee,
    followUpDueAt: l.followUpDueAt,
    followUpState: l.status === "FOLLOW_UP" ? followUpState(l.followUpDueAt) : ("NONE" as FollowUpState),
    notes: l.notes,
    interests: l.interests,
    optIn: l.optIn,
    firstContactAt: l.firstContactAt,
    lastMessageAt: l.lastMessageAt,
  };
}
