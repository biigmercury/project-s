import type { ConversationState } from "@/lib/api/types";

/**
 * "Self-aware" card styling. The backend already resolves each conversation to
 * one display `state` (needs a person > person handling > closed > converted >
 * lost > auto-replying); the card's accent follows it, so it changes by itself
 * when a hand-off happens or a lead converts.
 *
 *  needs_human  → red accent      waiting for someone to take over
 *  human_active → white / steel   a person is handling it
 *  ongoing      → soft lime       auto-reply is on
 *  won          → lime            lead converted
 *  closed       → no accent       lost, opted out, or conversation closed
 */
export type CardTone = "needs_human" | "human_active" | "ongoing" | "won" | "closed";

const TONE: Record<ConversationState, CardTone> = {
  NEEDS_PERSON: "needs_human",
  PERSON_HANDLING: "human_active",
  AUTO_REPLYING: "ongoing",
  CONVERTED: "won",
  LOST: "closed",
  CLOSED: "closed",
};

export function getCardTone(state: ConversationState): CardTone {
  return TONE[state];
}

/** Dashboard row order: most urgent first. */
export const STATE_ORDER: readonly ConversationState[] = [
  "NEEDS_PERSON",
  "PERSON_HANDLING",
  "AUTO_REPLYING",
  "CONVERTED",
  "LOST",
  "CLOSED",
];

export const STATE_TITLE: Record<ConversationState, string> = {
  NEEDS_PERSON: "Needs a person",
  PERSON_HANDLING: "Person handling",
  AUTO_REPLYING: "Auto-replying",
  CONVERTED: "Converted",
  LOST: "Lost / opted out",
  CLOSED: "Closed",
};
