"use client";

import { useState, type ReactNode } from "react";
import { Archive, ArchiveRestore, Hand, Play, Siren, Zap } from "lucide-react";
import type { Conversation } from "@/lib/api/types";
import { describeError } from "@/lib/api/errors";
import { formatRelativeShort } from "@/lib/format";
import { cn } from "@/lib/cn";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { WaitingFor } from "@/components/leads/waiting-for";

interface TakeoverBarProps {
  conversation: Conversation;
  currentUserId: string;
  canTakeOver: boolean;
  busy: "takeover" | "resume" | "close" | "reopen" | null;
  error: unknown;
  onTakeOver: () => void;
  onResume: () => void;
  onClose: () => void;
  onReopen: () => void;
}

type Mode = "auto" | "closed" | "needs_person" | "mine" | "someone_else";

function modeOf(c: Conversation, currentUserId: string): Mode {
  if (c.mode === "NEEDS_PERSON") return "needs_person";
  if (c.mode === "HUMAN") return c.takenOverBy?.id === currentUserId ? "mine" : "someone_else";
  return c.closedAt ? "closed" : "auto";
}

/**
 * The automation lock (FR-10). State always comes from the server response,
 * never flipped optimistically, so the UI can't claim auto-reply is paused when it isn't.
 */
export function TakeoverBar({
  conversation,
  currentUserId,
  canTakeOver,
  busy,
  error,
  onTakeOver,
  onResume,
  onClose,
  onReopen,
}: TakeoverBarProps) {
  const [confirm, setConfirm] = useState<"resume" | "takeover_from" | null>(null);
  const mode = modeOf(conversation, currentUserId);
  const since = conversation.modeChangedAt ? formatRelativeShort(conversation.modeChangedAt) : null;
  // A teammate replying in the WhatsApp phone app pauses auto-reply with no person attached.
  const handler = conversation.takenOverBy?.name ?? "Someone, from the WhatsApp app,";

  const config: Record<Mode, { icon: ReactNode; title: string; detail: ReactNode; className: string; iconClass: string }> = {
    auto: {
      icon: <Zap className="size-4" aria-hidden />,
      title: "Auto-reply is on",
      detail: "Your approved replies go out automatically. Take over to reply yourself.",
      className: "bg-lime-soft/70 ring-1 ring-inset ring-lime-strong/40",
      iconClass: "bg-lime text-on-lime",
    },
    closed: {
      icon: <Archive className="size-4" aria-hidden />,
      title: "This conversation is closed",
      detail: `Closed ${conversation.closedAt ? formatRelativeShort(conversation.closedAt) : ""}. Reopen it to keep it on the dashboard.`,
      className: "bg-surface-2 ring-1 ring-inset ring-line",
      iconClass: "bg-surface-3 text-ink-muted",
    },
    needs_person: {
      icon: <Siren className="size-4 animate-pulse-dot" aria-hidden />,
      title: "Auto-reply paused: this conversation needs a person",
      detail: (
        <>
          {conversation.handoffReason ?? "The customer needs a reply from your team."}
          {conversation.modeChangedAt ? (
            <>
              {" · "}
              <WaitingFor since={conversation.modeChangedAt} prefix="customer waiting" className="font-medium" />
            </>
          ) : null}
        </>
      ),
      // Soft red tint, not a solid red block: red flags urgency without taking over.
      className: "bg-danger-soft ring-1 ring-inset ring-danger/25",
      iconClass: "bg-danger text-on-danger",
    },
    mine: {
      icon: <Hand className="size-4" aria-hidden />,
      title: "You're handling this conversation",
      detail: `Auto-reply is paused${since ? ` since ${since}` : ""}. Nothing is sent automatically until you resume it.`,
      className: "bg-surface ring-1 ring-inset ring-line-strong",
      iconClass: "bg-ink text-canvas",
    },
    someone_else: {
      icon: <Hand className="size-4" aria-hidden />,
      title: `${handler} is handling this conversation`,
      detail: `Auto-reply is paused${since ? ` since ${since}` : ""}.`,
      className: "bg-surface ring-1 ring-inset ring-line-strong",
      iconClass: "bg-ink text-canvas",
    },
  };
  const current = config[mode];
  const disabled = busy !== null;

  return (
    // Compact strip: the chat below is the main element of this screen.
    <div className={cn("rounded-2xl px-3 py-2.5", current.className)}>
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2.5">
        <div className="flex min-w-[min(100%,9rem)] flex-1 items-center gap-3" role="status">
          <span className={cn("flex size-8 shrink-0 items-center justify-center rounded-full", current.iconClass)}>
            {current.icon}
          </span>
          <div className="min-w-0">
            <p className="text-sm leading-tight font-medium">{current.title}</p>
            {/* On phones the locked composer right below says the same for auto-reply. */}
            <p className={cn("text-xs text-ink-muted", mode === "auto" && "hidden sm:block")}>{current.detail}</p>
          </div>
        </div>

        {canTakeOver ? (
          <div className="flex max-w-full flex-wrap gap-2">
            {mode === "auto" ? (
              <>
                <Button variant="ghost" size="sm" onClick={onClose} loading={busy === "close"} disabled={disabled} icon={<Archive className="size-4" aria-hidden />}>
                  Close
                </Button>
                {/* Phones: the composer's full-width "Pause auto-reply & take over" does this. */}
                <Button
                  variant="primary"
                  size="sm"
                  onClick={onTakeOver}
                  loading={busy === "takeover"}
                  disabled={disabled}
                  icon={<Hand className="size-4" aria-hidden />}
                  className="max-sm:hidden"
                >
                  Take over
                </Button>
              </>
            ) : null}
            {mode === "closed" ? (
              <Button variant="primary" size="sm" onClick={onReopen} loading={busy === "reopen"} disabled={disabled} icon={<ArchiveRestore className="size-4" aria-hidden />}>
                Reopen
              </Button>
            ) : null}
            {mode === "needs_person" ? (
              <Button variant="primary" size="sm" onClick={onTakeOver} loading={busy === "takeover"} disabled={disabled} icon={<Hand className="size-4" aria-hidden />}>
                Take over
              </Button>
            ) : null}
            {mode === "someone_else" ? (
              <Button variant="primary" size="sm" onClick={() => setConfirm("takeover_from")} disabled={disabled} icon={<Hand className="size-4" aria-hidden />}>
                Take over
              </Button>
            ) : null}
            {mode === "needs_person" || mode === "mine" || mode === "someone_else" ? (
              <Button
                // Lime only when you're handling it. When a teammate is, resuming
                // takes the chat from them, so it shouldn't be the loudest button.
                variant={mode === "mine" ? "primary" : "ghost"}
                size="sm"
                onClick={() => setConfirm("resume")}
                disabled={disabled}
                icon={<Play className="size-4" aria-hidden />}
              >
                Resume auto-reply
              </Button>
            ) : null}
          </div>
        ) : null}
      </div>

      {error ? (
        <p role="alert" className="mt-2 text-sm font-medium text-danger-text">
          {describeError(error)}
        </p>
      ) : null}

      <ConfirmDialog
        open={confirm === "resume"}
        title="Resume auto-reply?"
        description="Your approved replies will go out automatically for this customer's next messages. Messages that came in while a person had the chat won't be answered automatically. You can take over again at any time."
        confirmLabel="Resume auto-reply"
        loading={busy === "resume"}
        onCancel={() => setConfirm(null)}
        onConfirm={() => {
          onResume();
          setConfirm(null);
        }}
      />
      <ConfirmDialog
        open={confirm === "takeover_from"}
        title={`Take over from ${conversation.takenOverBy?.name ?? "your teammate"}?`}
        description="They're currently handling this conversation. Only one person can reply at a time; you'll become the person handling it."
        confirmLabel="Take over"
        loading={busy === "takeover"}
        onCancel={() => setConfirm(null)}
        onConfirm={() => {
          onTakeOver();
          setConfirm(null);
        }}
      />
    </div>
  );
}
