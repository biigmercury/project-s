import type { ConversationListItem, FollowUpItem, Lead } from "@/lib/api/types";

/** Builders for unit tests, shaped like backend responses. Override only what a test cares about. */

export function makeLead(overrides: Partial<Lead> = {}): Lead {
  return {
    id: "lead_1",
    name: "Ngozi Adeyemi",
    profileName: "Ngozi A.",
    displayName: "Ngozi Adeyemi",
    phone: "2348030000101",
    source: "Instagram",
    status: "ENGAGED",
    statusSetBy: null,
    statusSetByAutomation: false,
    statusSetAt: null,
    assignee: null,
    followUpDueAt: null,
    followUpState: "NONE",
    notes: null,
    interests: [],
    firstContactAt: "2026-11-20T09:00:00.000Z",
    lastMessageAt: "2026-11-27T09:00:00.000Z",
    ...overrides,
  };
}

export function makeConversation(
  overrides: Partial<ConversationListItem> = {},
  lead: Partial<Lead> = {},
): ConversationListItem {
  return {
    id: "conv_1",
    state: "AUTO_REPLYING",
    mode: "AUTO",
    handoffReason: null,
    modeChangedAt: null,
    takenOverBy: null,
    closedAt: null,
    lastMessageAt: "2026-11-27T09:00:00.000Z",
    lead: makeLead(lead),
    lastMessage: null,
    lastReplyFailed: false,
    ...overrides,
  };
}

export function makeFollowUp(overrides: Partial<FollowUpItem> = {}): FollowUpItem {
  return { ...makeLead({ status: "FOLLOW_UP" }), conversationId: "conv_1", ...overrides };
}
