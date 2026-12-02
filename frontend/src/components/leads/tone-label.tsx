import { Archive, CircleCheckBig, CircleSlash, Hand, Siren, Zap, type LucideIcon } from "lucide-react";
import type { ConversationState } from "@/lib/api/types";
import { getCardTone, STATE_TITLE, type CardTone } from "@/lib/domain/card-tone";
import { cn } from "@/lib/cn";

export const STATE_ICON: Record<ConversationState, LucideIcon> = {
  NEEDS_PERSON: Siren,
  PERSON_HANDLING: Hand,
  AUTO_REPLYING: Zap,
  CONVERTED: CircleCheckBig,
  LOST: CircleSlash,
  CLOSED: Archive,
};

const TONE_TEXT_CLASS: Record<CardTone, string> = {
  needs_human: "text-danger-text",
  won: "text-lime-text",
  closed: "text-ink-subtle",
  human_active: "text-danger-text",
  ongoing: "text-ink-muted",
};

/** On the always-dark lead cards. */
const TONE_TEXT_ON_DARK: Record<CardTone, string> = {
  needs_human: "text-[#f04438]",
  won: "text-lime",
  closed: "text-white/45",
  human_active: "text-white/85",
  ongoing: "text-white/65",
};

/**
 * Text label for a conversation state, so colour is never the only signal
 * (colour-blind users, screen readers).
 */
export function ToneLabel({
  state,
  handlerLabel,
  showIcon = true,
  onDark = false,
  className,
}: {
  state: ConversationState;
  /** e.g. "You're handling" / "Tunde is handling", for PERSON_HANDLING. */
  handlerLabel?: string;
  /** Off when the icon is already shown elsewhere (e.g. the card notch). */
  showIcon?: boolean;
  /** Colours for the dark lead cards. */
  onDark?: boolean;
  className?: string;
}) {
  const Icon = STATE_ICON[state];
  const tone = getCardTone(state);
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 text-[11px] font-medium tracking-wider uppercase",
        onDark ? TONE_TEXT_ON_DARK[tone] : TONE_TEXT_CLASS[tone],
        className,
      )}
    >
      {showIcon ? <Icon className="size-3.5" aria-hidden /> : null}
      {state === "PERSON_HANDLING" && handlerLabel ? handlerLabel : STATE_TITLE[state]}
    </span>
  );
}
