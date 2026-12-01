import type { ConversationSummary, Lead, LeadListItem } from "@/lib/api/types";

/** Builders for unit tests. Override only the fields a test cares about. */

export function makeLead(overrides: Partial<Lead> = {}): Lead {
  return {
    id: "lead_1",
    businessId: "biz_glow",
    waIdentifier: "2348030000101",
    name: "Ngozi Adeyemi",
    avatarUrl: null,
    status: "ENGAGED",
    assignedUser: null,
    followUpDueAt: null,
    source: "Instagram",
    notes: null,
    statusChangedBy: null,
    statusChangedAt: null,
    createdAt: "2026-11-20T09:00:00.000Z",
    updatedAt: "2026-11-27T09:00:00.000Z",
    ...overrides,
  };
}

export function makeConversation(overrides: Partial<ConversationSummary> = {}): ConversationSummary {
  return {
    id: "conv_1",
    businessId: "biz_glow",
    leadId: "lead_1",
    isAutomationPaused: false,
    pausedBy: null,
    pausedAt: null,
    handoffReason: null,
    lastResumedBy: null,
    lastResumedAt: null,
    lastMessage: null,
    ...overrides,
  };
}

export function makeItem(
  lead: Partial<Lead> = {},
  conversation: Partial<ConversationSummary> | null = {},
): LeadListItem {
  return {
    lead: makeLead(lead),
    conversation: conversation === null ? null : makeConversation(conversation),
  };
}
