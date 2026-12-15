"use client";

import { useState, type ReactNode } from "react";
import { Archive, ArchiveRestore, Eye, Hand, Play, Siren, Undo2, Zap } from "lucide-react";
import type { Conversation } from "@/lib/api/types";
import { describeError } from "@/lib/api/errors";
import { formatRelativeShort } from "@/lib/format";
import { cn } from "@/lib/cn";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { WaitingFor } from "@/components/leads/waiting-for";
import { useShortcut } from "@/lib/use-shortcut";
import { SwapText } from "@/components/ui/motion";

interface TakeoverBarProps {
  conversation: Conversation;
  currentUserId: string;
  canTakeOver: boolean;
  /** The owner can release a chat a teammate is holding (e.g. they went home). */
  canRelease: boolean;
  busy: "takeover" | "resume" | "close" | "reopen" | "handback" | null;
  error: unknown;
  onTakeOver: () => void;
  onResume: () => void;
  onHandBack: () => void;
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
 * The automation lock (FR-10) and the handling lock (PRD v4): the first person
 * to take over owns the chat until they hand it back; nobody else can reply or
 * take it from them. State always comes from the server response.
 */
export function TakeoverBar({
  conversation,
  currentUserId,
  canTakeOver,
  canRelease,
  busy,
  error,
  onTakeOver,
  onResume,
  onHandBack,
  onClose,
  onReopen,
}: TakeoverBarProps) {
  const [confirm, setConfirm] = useState<"resume" | "handback" | "release" | null>(null);
  const mode = modeOf(conversation, currentUserId);
  // `t` takes over from a computer when the Take over button is showing.
  useShortcut("t", onTakeOver, canTakeOver && (mode === "auto" || mode === "needs_person") && busy === null);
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
      detail: `Only you can reply${since ? ` · since ${since}` : ""}. Hand it back if someone else should take it.`,
      className: "bg-surface ring-1 ring-inset ring-line-strong",
      iconClass: "bg-ink text-canvas",
    },
    someone_else: {
      icon: <Eye className="size-4" aria-hidden />,
      title: `${handler} is handling this conversation`,
      detail: `Only they can reply until they hand it back${since ? ` · since ${since}` : ""}. You're viewing it.`,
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
          <span key={mode} className={cn("flex size-8 shrink-0 animate-pop items-center justify-center rounded-full transition-colors", current.iconClass)}>
            {current.icon}
          </span>
          <div className="min-w-0">
            <p className="text-sm leading-tight font-medium">
              <SwapText>{current.title}</SwapText>
            </p>
            {/* On phones the locked composer right below says the same for auto-reply. */}
            <p className={cn("text-xs text-ink-muted", mode === "auto" && "hidden sm:block")}>{current.detail}</p>
          </div>
        </div>

        <div key={mode} className="reveal-children flex max-w-full flex-wrap gap-2">
          {canTakeOver && mode === "auto" ? (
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
                aria-keyshortcuts="t"
                title="Take over (T)"
              >
                Take over
              </Button>
            </>
          ) : null}
          {canTakeOver && mode === "closed" ? (
            <Button variant="primary" size="sm" onClick={onReopen} loading={busy === "reopen"} disabled={disabled} icon={<ArchiveRestore className="size-4" aria-hidden />}>
              Reopen
            </Button>
          ) : null}
          {canTakeOver && mode === "needs_person" ? (
            <Button variant="primary" size="sm" onClick={onTakeOver} loading={busy === "takeover"} disabled={disabled} icon={<Hand className="size-4" aria-hidden />} aria-keyshortcuts="t" title="Take over (T)">
              Take over
            </Button>
          ) : null}
          {mode === "mine" ? (
            <>
              <Button variant="ghost" size="sm" onClick={() => setConfirm("handback")} disabled={disabled} icon={<Undo2 className="size-4" aria-hidden />}>
                Hand back
              </Button>
              <Button variant="primary" size="sm" onClick={() => setConfirm("resume")} disabled={disabled} icon={<Play className="size-4" aria-hidden />}>
                Resume auto-reply
              </Button>
            </>
          ) : null}
          {mode === "someone_else" && canRelease ? (
            <Button variant="ghost" size="sm" onClick={() => setConfirm("release")} disabled={disabled} icon={<Undo2 className="size-4" aria-hidden />}>
              Release chat
            </Button>
          ) : null}
        </div>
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
        open={confirm === "handback"}
        title="Hand this chat back?"
        description="It goes back to the queue as Needs a person, and your team gets a ping. The first person to take over gets it."
        confirmLabel="Hand back"
        loading={busy === "handback"}
        onCancel={() => setConfirm(null)}
        onConfirm={() => {
          onHandBack();
          setConfirm(null);
        }}
      />
      <ConfirmDialog
        open={confirm === "release"}
        title={`Release this chat from ${conversation.takenOverBy?.name ?? "your teammate"}?`}
        description="They won't be able to reply any more. It goes back to the queue as Needs a person, and your team gets a ping."
        confirmLabel="Release chat"
        loading={busy === "handback"}
        onCancel={() => setConfirm(null)}
        onConfirm={() => {
          onHandBack();
          setConfirm(null);
        }}
      />
    </div>
  );
}
