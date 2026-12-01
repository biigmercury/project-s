import type { LeadStatus } from "@/lib/api/types";

export const LEAD_STATUSES: readonly LeadStatus[] = [
  "NEW",
  "ENGAGED",
  "FOLLOW_UP",
  "CONVERTED",
  "LOST",
  "OPTED_OUT",
] as const;

export const LEAD_STATUS_LABEL: Record<LeadStatus, string> = {
  NEW: "New",
  ENGAGED: "Engaged",
  FOLLOW_UP: "Follow-up / Pending",
  CONVERTED: "Converted",
  LOST: "Lost / Inactive",
  OPTED_OUT: "Opted-out",
};

/** Short labels for chips and badges where space is tight (360px). */
export const LEAD_STATUS_SHORT_LABEL: Record<LeadStatus, string> = {
  NEW: "New",
  ENGAGED: "Engaged",
  FOLLOW_UP: "Follow-up",
  CONVERTED: "Converted",
  LOST: "Lost",
  OPTED_OUT: "Opted-out",
};

/** PRD §10 definitions, shown as helper text in the status picker. */
export const LEAD_STATUS_DESCRIPTION: Record<LeadStatus, string> = {
  NEW: "Captured, but no meaningful exchange yet.",
  ENGAGED: "Customer and business have exchanged at least one meaningful message.",
  FOLLOW_UP: "A person needs to take a defined action. Requires an owner and due date.",
  CONVERTED: "You confirm the agreed business outcome happened.",
  LOST: "You confirm the lead is no longer active.",
  OPTED_OUT: "The customer asked to stop receiving messages.",
};

/** Outcome statuses: set manually, and excluded from the follow-up queue (FR-11, FR-12). */
export const OUTCOME_STATUSES: readonly LeadStatus[] = ["CONVERTED", "LOST", "OPTED_OUT"];

export function isOutcomeStatus(status: LeadStatus): boolean {
  return OUTCOME_STATUSES.includes(status);
}

export function isLeadStatus(value: string): value is LeadStatus {
  return (LEAD_STATUSES as readonly string[]).includes(value);
}

/** Opted-out customers must never be contacted proactively. */
export function isOptedOut(status: LeadStatus): boolean {
  return status === "OPTED_OUT";
}
