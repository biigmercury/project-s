import { Bot, CircleCheckBig, CircleSlash, Hand, Siren, type LucideIcon } from "lucide-react";
import type { CardTone } from "@/lib/domain/card-tone";
import { cn } from "@/lib/cn";

export const TONE_ICON: Record<CardTone, LucideIcon> = {
  needs_human: Siren,
  won: CircleCheckBig,
  closed: CircleSlash,
  human_active: Hand,
  ongoing: Bot,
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

/** Plain-language tone name, also used for the dashboard row headings. */
export const TONE_TITLE: Record<CardTone, string> = {
  needs_human: "Needs a person",
  human_active: "Person handling",
  ongoing: "AI replying",
  won: "Converted",
  closed: "Lost / opted out",
};

function toneText(tone: CardTone, handlerLabel?: string): string {
  switch (tone) {
    case "needs_human":
      return "Needs a person";
    case "won":
      return "Converted";
    case "closed":
      return "Closed";
    case "human_active":
      return handlerLabel ?? "Person handling";
    case "ongoing":
      return "AI replying";
  }
}

/**
 * Text label for a card tone, so colour is never the only signal
 * (colour-blind users, screen readers).
 */
export function ToneLabel({
  tone,
  handlerLabel,
  showIcon = true,
  onDark = false,
  className,
}: {
  tone: CardTone;
  /** e.g. "You're handling" / "Tunde is handling", for `human_active`. */
  handlerLabel?: string;
  /** Off when the icon is already shown elsewhere (e.g. the card notch). */
  showIcon?: boolean;
  /** Colours for the dark lead cards. */
  onDark?: boolean;
  className?: string;
}) {
  const Icon = TONE_ICON[tone];
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 text-[11px] font-medium tracking-wider uppercase",
        onDark ? TONE_TEXT_ON_DARK[tone] : TONE_TEXT_CLASS[tone],
        className,
      )}
    >
      {showIcon ? <Icon className="size-3.5" aria-hidden /> : null}
      {toneText(tone, handlerLabel)}
    </span>
  );
}
