"use client";

import { useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { ArrowLeft, Lock, MessageSquareOff } from "lucide-react";
import { isApiError } from "@/lib/api/errors";
import type { TimelineMessage } from "@/lib/api/types";
import { isOptedOut } from "@/lib/domain/lead-status";
import { displayLeadName, formatPhone } from "@/lib/format";
import { cn } from "@/lib/cn";
import { useCurrentUser, useWorkspace } from "@/lib/session/session-context";
import {
  useCloseConversation,
  useConversation,
  useHandBack,
  useReopenConversation,
  useResume,
  useRetryMessage,
  useSendMessage,
  useTakeOver,
} from "@/features/conversations/use-conversation";
import { useDeleteLead, useMembers, useUpdateLead } from "@/features/leads/use-leads";
import { Avatar } from "@/components/ui/avatar";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState, ErrorState } from "@/components/ui/states";
import { StatusBadge } from "@/components/leads/status-badge";
import { ToneLabel } from "@/components/leads/tone-label";
import { ExportChatButton } from "@/components/conversation/export-chat-button";
import { LeadDetailsPanel } from "@/components/conversation/lead-details-panel";
import { LeadScheduled } from "@/components/follow-ups/lead-scheduled";
import { ReplyComposer } from "@/components/conversation/reply-composer";
import { TakeoverBar } from "@/components/conversation/takeover-bar";
import { Timeline } from "@/components/conversation/timeline";

/** Fills the viewport below the 3.5rem header, minus <main> padding, so only the timeline scrolls. */
// Phones subtract the header; desktop has no header (the sidebar holds it), only main's padding.
const VIEW_HEIGHT = "h-[calc(100dvh-3.5rem-1.5rem)] md:h-[calc(100dvh-2rem)]";

export function ConversationView() {
  const params = useParams<{ conversationId: string }>();
  const conversationId = params.conversationId;
  const detail = useConversation(conversationId);

  if (detail.isPending) return <ConversationSkeleton />;

  if (detail.isError) {
    if (isApiError(detail.error) && detail.error.code === "CONVERSATION_LOCKED") {
      // Handling lock: a teammate has this chat; only they (and owner/manager, read-only) can open it.
      return (
        <div className="mx-auto max-w-lg pt-10">
          <EmptyState
            icon={Lock}
            title={detail.error.message}
            description="Only the person handling a chat can open it. It comes back to the queue when they hand it back."
            action={<BackLink />}
          />
        </div>
      );
    }
    if (isApiError(detail.error) && detail.error.isNotAccessible) {
      // Same message for "doesn't exist" and "belongs to another workspace" (FR-02).
      return (
        <div className="mx-auto max-w-lg pt-10">
          <EmptyState
            icon={MessageSquareOff}
            title="Conversation not found"
            description="It may have been deleted, or it belongs to a different workspace."
            action={<BackLink />}
          />
        </div>
      );
    }
    return (
      <div className="mx-auto max-w-lg pt-10">
        <ErrorState
          title="Couldn't load this conversation"
          error={detail.error}
          onRetry={() => void detail.refetch()}
          retrying={detail.isRefetching}
        />
      </div>
    );
  }

  return <ConversationLoaded conversationId={conversationId} />;
}

function ConversationLoaded({ conversationId }: { conversationId: string }) {
  const router = useRouter();
  const user = useCurrentUser();
  const { can, role } = useWorkspace();
  const [mobileTab, setMobileTab] = useState<"chat" | "details">("chat");

  const detail = useConversation(conversationId);
  const members = useMembers();
  const takeOver = useTakeOver(conversationId);
  const resume = useResume(conversationId);
  const handBack = useHandBack(conversationId);
  const close = useCloseConversation(conversationId);
  const reopen = useReopenConversation(conversationId);
  const retryMessage = useRetryMessage(conversationId);
  const deleteLead = useDeleteLead();
  const { outbox, send, retry, discard } = useSendMessage(conversationId);

  // ConversationView only renders this once detail has loaded.
  const conversation = detail.data!;
  const { lead } = conversation;
  const updateLead = useUpdateLead(lead.id);

  const name = displayLeadName(lead);
  const isMine = conversation.mode === "HUMAN" && conversation.takenOverBy?.id === user.id;
  const canReply = can("conversation:reply") && isMine;
  const handlerName = conversation.takenOverBy?.name ?? "Someone, from the WhatsApp app,";

  // Same rule as the takeover bar: closed only shows while nobody has taken it over.
  const isClosed = conversation.mode === "AUTO" && conversation.closedAt !== null;

  const disabledReason = !can("conversation:reply")
    ? "You don't have permission to reply in this workspace."
    : isClosed
      ? "This conversation is closed. Reopen it to reply."
      : conversation.mode === "AUTO"
        ? "Auto-reply is on. Take over to reply yourself."
        : conversation.mode === "HUMAN"
          ? `${handlerName} is handling this conversation. Only they can reply.`
          : "This conversation is waiting for a person. Take over to reply.";

  const canRetry = (message: TimelineMessage) =>
    message.sendState === "FAILED" &&
    message.direction === "OUTBOUND" &&
    message.senderType === "USER" &&
    message.sender?.id === user.id &&
    canReply;

  const actions = [takeOver, resume, close, reopen, handBack] as const;
  const busy = takeOver.isPending
    ? "takeover"
    : resume.isPending
      ? "resume"
      : close.isPending
        ? "close"
        : reopen.isPending
          ? "reopen"
          : handBack.isPending
            ? "handback"
            : null;
  // Action errors show as toasts (see useConversationAction); only a failed retry stays inline.
  const lockError = retryMessage.error;
  const runAction = (action: (typeof actions)[number]) => {
    actions.forEach((a) => a !== action && a.reset());
    action.mutate();
  };

  return (
    // Desktop: the name header sits above the chat only, so the details column
    // starts at the top and the chat gets all the remaining height.
    <div
      className={cn(
        "mx-auto flex max-w-[1600px] flex-col gap-3 lg:grid lg:grid-cols-[minmax(0,1fr)_340px] lg:grid-rows-[auto_minmax(0,1fr)] lg:gap-x-4 lg:gap-y-3",
        VIEW_HEIGHT,
      )}
    >
      <div className="flex items-center gap-3 lg:col-start-1 lg:row-start-1">
        <BackLink compact />
        <Avatar name={name} src={lead.avatarUrl} seed={lead.id} />
        <div className="min-w-0 flex-1">
          <h1 className="truncate font-display text-base leading-tight font-medium md:text-lg">{name}</h1>
          <p className="truncate text-xs text-ink-subtle">
            {lead.name || lead.profileName ? formatPhone(lead.phone) : (lead.source ?? "WhatsApp")}
          </p>
        </div>
        <div className="hidden items-center gap-3 sm:flex">
          <ToneLabel
            state={conversation.state}
            handlerLabel={
              conversation.takenOverBy
                ? conversation.takenOverBy.id === user.id
                  ? "You're handling"
                  : `${conversation.takenOverBy.name.split(" ")[0]} is handling`
                : undefined
            }
          />
          <StatusBadge status={lead.status} />
        </div>
        <ExportChatButton lead={lead} />
      </div>

      {/* Mobile tabs */}
      <div
        role="tablist"
        aria-label="Conversation sections"
        className="glass-dark grid grid-cols-2 gap-1 rounded-full p-1 lg:hidden"
        onKeyDown={(event) => {
          // ARIA tabs pattern: arrows / Home / End move between tabs.
          if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
          event.preventDefault();
          const next =
            event.key === "Home" ? "chat" : event.key === "End" ? "details" : mobileTab === "chat" ? "details" : "chat";
          setMobileTab(next);
          document.getElementById(`tab-${next}`)?.focus();
        }}
      >
        {(["chat", "details"] as const).map((tab) => (
          <button
            key={tab}
            role="tab"
            type="button"
            id={`tab-${tab}`}
            aria-selected={mobileTab === tab}
            aria-controls={`panel-${tab}`}
            tabIndex={mobileTab === tab ? 0 : -1}
            onClick={() => setMobileTab(tab)}
            className={cn(
              "h-9 rounded-full text-sm font-medium transition-colors",
              mobileTab === tab ? "bg-ink text-canvas" : "text-ink-muted hover:text-ink",
            )}
          >
            {tab === "chat" ? "Chat" : "Lead details"}
          </button>
        ))}
      </div>

      {/* Chat column */}
      <section
        id="panel-chat"
        aria-labelledby="tab-chat"
        className={cn(
          "min-h-0 flex-1 flex-col overflow-hidden rounded-card border border-line bg-surface shadow-sm lg:col-start-1 lg:row-start-2 lg:flex",
          mobileTab === "chat" ? "flex" : "hidden",
        )}
      >
        <div className="p-2">
          <TakeoverBar
            conversation={conversation}
            currentUserId={user.id}
            canTakeOver={can("conversation:takeover")}
            canRelease={role === "OWNER"}
            busy={busy}
            error={lockError}
            onTakeOver={() => runAction(takeOver)}
            onResume={() => runAction(resume)}
            onHandBack={() => runAction(handBack)}
            onClose={() => runAction(close)}
            onReopen={() => runAction(reopen)}
          />
        </div>

        {detail.isError ? (
          <p role="alert" className="mx-3 rounded-xl bg-danger-soft px-3 py-2 text-xs text-danger-text">
            Couldn&apos;t refresh. Showing the last loaded messages.
          </p>
        ) : null}
          <Timeline
            items={conversation.timeline}
            outbox={outbox}
            currentUserId={user.id}
            canRetry={canRetry}
            onRetryMessage={(id) => retryMessage.mutate(id)}
            retryingMessageId={retryMessage.isPending ? (retryMessage.variables ?? null) : null}
            onRetryOutbox={retry}
            onDiscardOutbox={discard}
          />

        <ReplyComposer
          enabled={canReply}
          disabledReason={disabledReason}
          optedOut={isOptedOut(lead.status)}
          onSend={send}
          takeOver={
            // Nobody can take a chat from a teammate (handling lock);
            // a closed conversation is reopened from the bar first.
            can("conversation:takeover") && conversation.mode !== "HUMAN" && !isClosed
              ? {
                  label: conversation.mode === "AUTO" ? "Pause auto-reply & take over" : "Take over",
                  loading: takeOver.isPending,
                  disabled: busy !== null,
                  onClick: () => runAction(takeOver),
                }
              : undefined
          }
        />
      </section>

      {/* Lead details column */}
      <aside
        id="panel-details"
        aria-labelledby="tab-details"
        className={cn(
          "min-h-0 flex-1 overflow-y-auto rounded-card border border-line bg-surface p-4 shadow-sm sm:p-5 lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:block",
          mobileTab === "details" ? "block" : "hidden",
        )}
      >
        <h2 className="mb-4 font-display text-base font-medium">Lead details</h2>
        <LeadDetailsPanel
          key={lead.id}
          lead={lead}
          members={members.data}
          currentUserId={user.id}
          canEdit={can("lead:update")}
          saving={updateLead.isPending}
          onSave={(input) => updateLead.mutateAsync(input)}
          deleting={deleteLead.isPending}
          onDelete={
            can("lead:delete")
              ? async () => {
                  await deleteLead.mutateAsync(lead.id);
                  router.replace("/dashboard");
                }
              : undefined
          }
        />
        <LeadScheduled lead={lead} />
      </aside>
    </div>
  );
}

function BackLink({ compact = false }: { compact?: boolean }) {
  return (
    <Link
      href="/dashboard"
      className={cn(
        "inline-flex shrink-0 items-center justify-center gap-2 rounded-full text-sm font-medium text-ink-muted transition-colors hover:bg-surface-3 hover:text-ink",
        compact ? "size-10" : "h-11 bg-surface-3 px-4 text-ink",
      )}
      aria-label={compact ? "Back to leads" : undefined}
    >
      <ArrowLeft className="size-4" aria-hidden />
      {compact ? null : "Back to leads"}
    </Link>
  );
}

function ConversationSkeleton() {
  return (
    <div role="status" className={cn("mx-auto flex max-w-[1600px] flex-col gap-4", VIEW_HEIGHT)}>
      <span className="sr-only">Loading conversation…</span>
      <div className="flex items-center gap-3" aria-hidden>
        <Skeleton className="size-10 rounded-full" />
        <div className="space-y-2">
          <Skeleton className="h-5 w-48" />
          <Skeleton className="h-3 w-28" />
        </div>
      </div>
      <div className="flex-1 rounded-card border border-line bg-surface p-3" aria-hidden>
        <Skeleton className="h-16 w-full rounded-2xl" />
        <TimelineSkeleton />
      </div>
    </div>
  );
}

function TimelineSkeleton() {
  return (
    <div className="flex-1 space-y-4 px-4 py-6" aria-hidden>
      <Skeleton className="h-12 w-2/3 rounded-2xl" />
      <Skeleton className="ml-auto h-16 w-3/4 rounded-2xl" />
      <Skeleton className="h-10 w-1/2 rounded-2xl" />
      <Skeleton className="ml-auto h-12 w-2/3 rounded-2xl" />
    </div>
  );
}
