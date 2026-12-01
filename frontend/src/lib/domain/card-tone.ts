import type { Conversation, HandoffReason, Lead } from "@/lib/api/types";

/**
 * "Self-aware" card states. A card's colour is derived from data, never set by
 * hand, so it changes automatically when the AI hands off or a lead converts.
 *
 *  needs_human  → deep red  AI paused and nobody has claimed it yet
 *  won          → lime      lead CONVERTED
 *  closed       → muted     lead LOST or OPTED_OUT
 *  human_active → grey + red hand icon, a person is handling it
 *  ongoing      → grey      AI handling a normal conversation
 */
export type CardTone = "needs_human" | "won" | "closed" | "human_active" | "ongoing";

type ConversationState = Pick<Conversation, "isAutomationPaused" | "pausedBy"> | null;

/**
 * ASSUMPTION: "needs human" is derived as `isAutomationPaused && pausedBy === null`,
 * i.e. the system paused it and no person has taken over yet.
 *
 * Precedence: needs_human wins over everything, because a converted customer
 * asking a question still needs a person.
 */
export function getCardTone(lead: Pick<Lead, "status">, conversation: ConversationState): CardTone {
  if (conversation?.isAutomationPaused && conversation.pausedBy === null) return "needs_human";
  if (lead.status === "CONVERTED") return "won";
  if (lead.status === "LOST" || lead.status === "OPTED_OUT") return "closed";
  if (conversation?.isAutomationPaused) return "human_active";
  return "ongoing";
}

export function needsHuman(conversation: ConversationState): boolean {
  return Boolean(conversation?.isAutomationPaused && conversation.pausedBy === null);
}

/** Sort weight used for the default "attention first" ordering. */
export const CARD_TONE_PRIORITY: Record<CardTone, number> = {
  needs_human: 0,
  human_active: 1,
  ongoing: 2,
  won: 3,
  closed: 4,
};

export const HANDOFF_REASON_LABEL: Record<HandoffReason, string> = {
  AI_UNCERTAIN: "AI wasn't sure how to answer",
  SENSITIVE_TOPIC: "Sensitive request",
  PAYMENT: "Payment question",
  HANDOFF_RULE: "Matched a handoff rule",
  SPEND_CAP: "AI spend cap reached",
  MANUAL: "Taken over by a person",
};
