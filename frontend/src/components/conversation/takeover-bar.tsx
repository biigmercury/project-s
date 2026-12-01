"use client";

import { useState, type ReactNode } from "react";
import { Bot, Hand, Play, Siren } from "lucide-react";
import type { Conversation } from "@/lib/api/types";
import { describeError } from "@/lib/api/errors";
import { HANDOFF_REASON_LABEL } from "@/lib/domain/card-tone";
import { formatRelativeShort } from "@/lib/format";
import { cn } from "@/lib/cn";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { WaitingFor } from "@/components/leads/waiting-for";

interface TakeoverBarProps {
  conversation: Conversation;
  currentUserId: string;
  canTakeOver: boolean;
  takingOver: boolean;
  resuming: boolean;
  error: unknown;
  onTakeOver: () => void;
  onResume: () => void;
}

type Mode = "ai_active" | "needs_human" | "mine" | "someone_else";

function modeOf(conversation: Conversation, currentUserId: string): Mode {
  if (!conversation.isAutomationPaused) return "ai_active";
  if (!conversation.pausedBy) return "needs_human";
  return conversation.pausedBy.id === currentUserId ? "mine" : "someone_else";
}

/**
 * The automation lock (FR-10). State always comes from the server response,
 * never flipped optimistically, so the UI can't claim the AI is paused when it isn't.
 */
export function TakeoverBar({
  conversation,
  currentUserId,
  canTakeOver,
  takingOver,
  resuming,
  error,
  onTakeOver,
  onResume,
}: TakeoverBarProps) {
  const [confirm, setConfirm] = useState<"resume" | "takeover_from" | null>(null);
  const mode = modeOf(conversation, currentUserId);
  const busy = takingOver || resuming;
  const reason =
    conversation.handoffReason && conversation.handoffReason !== "MANUAL"
      ? HANDOFF_REASON_LABEL[conversation.handoffReason]
      : null;

  const config: Record<Mode, { icon: ReactNode; title: string; detail: ReactNode; className: string; iconClass: string }> = {
    ai_active: {
      icon: <Bot className="size-4" aria-hidden />,
      title: "AI is replying automatically",
      detail: conversation.lastResumedBy
        ? `Resumed by ${conversation.lastResumedBy.id === currentUserId ? "you" : conversation.lastResumedBy.name}${conversation.lastResumedAt ? ` · ${formatRelativeShort(conversation.lastResumedAt)}` : ""}`
        : "Take over to pause the AI and reply yourself.",
      className: "bg-lime-soft/70 ring-1 ring-inset ring-lime-strong/40",
      iconClass: "bg-lime text-on-lime",
    },
    needs_human: {
      icon: <Siren className="size-4 animate-pulse-dot" aria-hidden />,
      title: "AI paused: this conversation needs a person",
      detail: (
        <>
          {reason ?? "The AI couldn't answer safely."}
          {conversation.pausedAt ? (
            <>
              {" · "}
              <WaitingFor since={conversation.pausedAt} prefix="customer waiting" className="font-medium" />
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
      detail: `AI is paused${conversation.pausedAt ? ` since ${formatRelativeShort(conversation.pausedAt)}` : ""}. It won't reply until you resume it.`,
      className: "bg-surface ring-1 ring-inset ring-line-strong",
      iconClass: "bg-ink text-canvas",
    },
    someone_else: {
      icon: <Hand className="size-4" aria-hidden />,
      title: `${conversation.pausedBy?.name ?? "A teammate"} is handling this conversation`,
      detail: `AI is paused${conversation.pausedAt ? ` since ${formatRelativeShort(conversation.pausedAt)}` : ""}.`,
      className: "bg-surface ring-1 ring-inset ring-line-strong",
      iconClass: "bg-ink text-canvas",
    },
  };
  const current = config[mode];

  return (
    // Compact strip: the chat below is the main element of this screen.
    <div className={cn("rounded-2xl px-3 py-2.5", current.className)}>
      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 items-center gap-3" role="status">
          <span className={cn("flex size-8 shrink-0 items-center justify-center rounded-full", current.iconClass)}>
            {current.icon}
          </span>
          <div className="min-w-0">
            <p className="text-sm leading-tight font-medium">{current.title}</p>
            <p className="text-xs text-ink-muted">{current.detail}</p>
          </div>
        </div>

        {canTakeOver ? (
          <div className="flex shrink-0 flex-wrap gap-2">
            {mode === "ai_active" ? (
              <Button variant="primary" size="sm" onClick={onTakeOver} loading={takingOver} disabled={busy} icon={<Hand className="size-4" aria-hidden />}>
                Pause AI &amp; take over
              </Button>
            ) : null}
            {mode === "needs_human" ? (
              <Button variant="primary" size="sm" onClick={onTakeOver} loading={takingOver} disabled={busy} icon={<Hand className="size-4" aria-hidden />}>
                Take over
              </Button>
            ) : null}
            {mode === "someone_else" ? (
              <Button variant="primary" size="sm" onClick={() => setConfirm("takeover_from")} disabled={busy} icon={<Hand className="size-4" aria-hidden />}>
                Take over
              </Button>
            ) : null}
            {mode !== "ai_active" ? (
              <Button
                // Lime only when you're handling it. When a teammate is, resuming
                // takes the chat from them, so it shouldn't be the loudest button.
                variant={mode === "mine" ? "primary" : "ghost"}
                size="sm"
                onClick={() => setConfirm("resume")}
                disabled={busy}
                icon={<Play className="size-4" aria-hidden />}
              >
                Resume AI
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
        title="Resume AI replies?"
        description="The AI will answer this customer's next message automatically, using your business information. You can take over again at any time."
        confirmLabel="Resume AI"
        loading={resuming}
        onCancel={() => setConfirm(null)}
        onConfirm={() => {
          onResume();
          setConfirm(null);
        }}
      />
      <ConfirmDialog
        open={confirm === "takeover_from"}
        title={`Take over from ${conversation.pausedBy?.name ?? "your teammate"}?`}
        description="They're currently handling this conversation. Only one person can reply at a time; you'll become the person handling it."
        confirmLabel="Take over"
        loading={takingOver}
        onCancel={() => setConfirm(null)}
        onConfirm={() => {
          onTakeOver();
          setConfirm(null);
        }}
      />
    </div>
  );
}
