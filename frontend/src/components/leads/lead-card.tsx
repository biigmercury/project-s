import type { CSSProperties } from "react";
import Link from "next/link";
import { AlertCircle, ArrowUpRight, CalendarClock, UserRound } from "lucide-react";
import type { LeadListItem } from "@/lib/api/types";
import { getCardTone, HANDOFF_REASON_LABEL, type CardTone } from "@/lib/domain/card-tone";
import { isOutcomeStatus } from "@/lib/domain/lead-status";
import { displayLeadName, formatDue, formatRelativeShort, formatWaIdentifier } from "@/lib/format";
import { cn } from "@/lib/cn";
import { Avatar } from "@/components/ui/avatar";
import { StatusBadge } from "./status-badge";
import { TONE_ICON, ToneLabel } from "./tone-label";
import { WaitingFor } from "./waiting-for";

/**
 * Accent for the `card-steam` gradient (globals.css): the colour the card
 * fades into, by urgency or stage. Closed leads get none.
 */
const TONE_ACCENT: Record<CardTone, string> = {
  needs_human: "#e5372b",
  human_active: "#dfe3dc", // white / steel
  ongoing: "rgb(198 244 50 / 0.5)", // soft lime: the AI is on it
  won: "#c6f432", // full lime
  closed: "transparent",
};

/** Icon in the notch, on the page background (so theme tokens). */
const TONE_NOTCH: Record<CardTone, string> = {
  needs_human: "text-danger-text",
  won: "text-lime-text",
  human_active: "text-danger-text",
  ongoing: "text-ink-muted",
  closed: "text-ink-subtle",
};

interface LeadCardProps {
  item: LeadListItem;
  currentUserId: string;
}

/**
 * A "self-aware" lead card: its accent and label come from the lead status and
 * the conversation's automation state (see lib/domain/card-tone.ts). The card
 * itself is always dark; the page around it follows the theme.
 */
export function LeadCard({ item, currentUserId }: LeadCardProps) {
  const { lead, conversation } = item;
  const tone = getCardTone(lead, conversation);
  const name = displayLeadName(lead);
  const last = conversation?.lastMessage ?? null;
  const due =
    lead.followUpDueAt && !isOutcomeStatus(lead.status) ? formatDue(lead.followUpDueAt) : null;
  const pausedBy = conversation?.pausedBy ?? null;
  const handlerLabel = pausedBy
    ? pausedBy.id === currentUserId
      ? "You're handling"
      : `${pausedBy.name.split(" ")[0]} is handling`
    : undefined;
  const lastAuthor = last?.author === "AI" ? "AI: " : last?.author === "HUMAN" ? "Staff: " : "";
  const closed = tone === "closed";

  const content = (
    <>
      {/* The notch takes 64px + a 16px curve; pr-[4.5rem] keeps the time clear of it with room to breathe. */}
      <div className="flex items-start justify-between gap-3 pr-[4.5rem]">
        <ToneLabel tone={tone} handlerLabel={handlerLabel} showIcon={false} onDark />
        {tone === "needs_human" && conversation?.pausedAt ? (
          // How long the customer has waited matters more here than the clock time.
          <WaitingFor since={conversation.pausedAt} className="shrink-0 text-[11px] font-medium text-[#f04438]" />
        ) : last ? (
          <time dateTime={last.createdAt} className="shrink-0 text-[11px] text-white/50">
            {formatRelativeShort(last.createdAt)}
          </time>
        ) : null}
      </div>

      <div className="flex items-center gap-3">
        <Avatar name={name} src={lead.avatarUrl} seed={lead.id} className={cn("ring-2 ring-white/10", closed && "opacity-60 grayscale")} />
        <div className="min-w-0 flex-1">
          <h3 className="truncate text-[15px] leading-tight font-medium text-white">{name}</h3>
          <p className="truncate text-xs text-white/50">
            {lead.name ? formatWaIdentifier(lead.waIdentifier) : (lead.source ?? "WhatsApp")}
          </p>
        </div>
      </div>

      {tone === "needs_human" && conversation?.handoffReason ? (
        <p className="flex items-center gap-1.5 text-[13px] font-medium text-white">
          <AlertCircle className="size-3.5 shrink-0 text-[#f04438]" aria-hidden />
          {HANDOFF_REASON_LABEL[conversation.handoffReason]}
        </p>
      ) : null}

      <p className={cn("line-clamp-2 min-h-10 text-[13px] leading-5", closed ? "text-white/40" : "text-white/70")}>
        {last ? (
          <>
            <span className="text-white/90">{lastAuthor}</span>
            {last.body}
          </>
        ) : (
          "No messages yet"
        )}
      </p>
      {last?.deliveryState === "FAILED" ? (
        <p className="-mt-2 flex items-center gap-1 text-xs font-medium text-[#f04438]">
          <AlertCircle className="size-3.5" aria-hidden />
          Last reply not sent
        </p>
      ) : null}

      <div className="mt-auto flex flex-wrap items-center gap-1.5 pt-1">
        <StatusBadge status={lead.status} onDark />
        {due ? (
          <span
            className={cn(
              "inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium ring-1 backdrop-blur-sm",
              due.overdue ? "bg-black/45 text-[#f04438] ring-[#f04438]/35" : "bg-black/45 text-[#f5c46b] ring-[#f5c46b]/25",
            )}
          >
            <CalendarClock className="size-3" aria-hidden />
            {due.label}
          </span>
        ) : null}
        {/* Dark chip so it stays readable over any accent colour in the corner. */}
        <span className="ml-auto inline-flex min-w-0 items-center gap-1 rounded-full bg-black/45 px-2 py-1 text-[11px] text-white/80 ring-1 ring-white/10 backdrop-blur-sm">
          <UserRound className="size-3 shrink-0" aria-hidden />
          <span className="truncate">
            <span className="sr-only">Assigned to </span>
            {lead.assignedUser
              ? lead.assignedUser.id === currentUserId
                ? "You"
                : lead.assignedUser.name.split(" ")[0]
              : "Unassigned"}
          </span>
        </span>
      </div>
    </>
  );

  const ToneIcon = TONE_ICON[tone];
  const interactive = Boolean(conversation);
  const body = (
    <>
      <span
        aria-hidden
        style={{ "--card-accent": TONE_ACCENT[tone] } as CSSProperties}
        className={cn(
          "card-notch card-steam absolute inset-0 rounded-card shadow-[0_18px_40px_-18px_rgb(0_0_0/0.45)] transition-[filter]",
          interactive && "group-hover:brightness-125",
          closed && "opacity-80",
        )}
      />
      <span
        aria-hidden
        className={cn(
          "absolute top-0 right-0 flex size-14 items-center justify-center rounded-full transition-transform",
          TONE_NOTCH[tone],
          interactive && "group-hover:scale-110",
        )}
      >
        <ToneIcon
          className={cn(
            "size-5",
            tone === "needs_human" && "animate-pulse-dot",
            interactive && "group-hover:hidden group-focus-visible:hidden",
          )}
        />
        {interactive ? <ArrowUpRight className="hidden size-5 group-hover:block group-focus-visible:block" /> : null}
      </span>
      <div className="relative flex h-full min-h-52 flex-col gap-3 p-4">{content}</div>
    </>
  );

  const className = "group relative block h-full rounded-card";

  if (!conversation) {
    return <article className={className}>{body}</article>;
  }

  return (
    <Link
      href={`/conversations/${conversation.id}`}
      prefetch={false}
      className={className}
      aria-label={`${name}. ${toneDescription(tone)}. Open conversation`}
    >
      {body}
    </Link>
  );
}

function toneDescription(tone: CardTone): string {
  switch (tone) {
    case "needs_human":
      return "Needs a person";
    case "won":
      return "Converted";
    case "closed":
      return "Closed";
    case "human_active":
      return "A person is handling this conversation";
    case "ongoing":
      return "AI is replying";
  }
}
