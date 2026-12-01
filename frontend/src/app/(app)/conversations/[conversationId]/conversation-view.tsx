"use client";

import { useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft, MessageSquareOff } from "lucide-react";
import { isApiError } from "@/lib/api/errors";
import type { Message } from "@/lib/api/types";
import { getCardTone } from "@/lib/domain/card-tone";
import { isOptedOut } from "@/lib/domain/lead-status";
import { displayLeadName, formatWaIdentifier } from "@/lib/format";
import { cn } from "@/lib/cn";
import { useCurrentUser, useWorkspace } from "@/lib/session/session-context";
import {
  useConversation,
  useHandoffEvents,
  useMessages,
  useResumeAutomation,
  useRetryMessage,
  useSendMessage,
  useTakeOver,
} from "@/features/conversations/use-conversation";
import { useMembers, useUpdateLead } from "@/features/leads/use-leads";
import { Avatar } from "@/components/ui/avatar";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState, ErrorState } from "@/components/ui/states";
import { StatusBadge } from "@/components/leads/status-badge";
import { ToneLabel } from "@/components/leads/tone-label";
import { LeadDetailsPanel } from "@/components/conversation/lead-details-panel";
import { ReplyComposer } from "@/components/conversation/reply-composer";
import { TakeoverBar } from "@/components/conversation/takeover-bar";
import { Timeline } from "@/components/conversation/timeline";

/** Fills the viewport below the 3.5rem header, minus <main> padding, so only the timeline scrolls. */
const VIEW_HEIGHT = "h-[calc(100dvh-3.5rem-1.5rem)] md:h-[calc(100dvh-3.5rem-2rem)]";

export function ConversationView() {
  const params = useParams<{ conversationId: string }>();
  const conversationId = params.conversationId;
  const detail = useConversation(conversationId);

  if (detail.isPending) return <ConversationSkeleton />;

  if (detail.isError) {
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
  const user = useCurrentUser();
  const { can } = useWorkspace();
  const [mobileTab, setMobileTab] = useState<"chat" | "details">("chat");

  const detail = useConversation(conversationId);
  const messages = useMessages(conversationId);
  const events = useHandoffEvents(conversationId);
  const members = useMembers();
  const takeOver = useTakeOver(conversationId);
  const resume = useResumeAutomation(conversationId);
  const retryMessage = useRetryMessage(conversationId);
  const { outbox, send, retry, discard } = useSendMessage(conversationId);

  // ConversationView only renders this once detail has loaded.
  const { conversation, lead } = detail.data!;
  const updateLead = useUpdateLead(lead.id);

  const tone = getCardTone(lead, conversation);
  const name = displayLeadName(lead);
  const isMine = conversation.isAutomationPaused && conversation.pausedBy?.id === user.id;
  const canReply = can("conversation:reply") && isMine;

  const disabledReason = !can("conversation:reply")
    ? "You don't have permission to reply in this workspace."
    : !conversation.isAutomationPaused
      ? "The AI is replying automatically. Take over to reply yourself."
      : conversation.pausedBy
        ? `${conversation.pausedBy.name} is handling this conversation. Take over to reply.`
        : "This conversation is waiting for a person. Take over to reply.";

  const canRetry = (message: Message) =>
    message.deliveryState === "FAILED" &&
    message.direction === "OUTBOUND" &&
    message.author === "HUMAN" &&
    message.sentBy?.id === user.id &&
    canReply;

  const lockError = takeOver.error ?? resume.error ?? retryMessage.error;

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
            {lead.name ? formatWaIdentifier(lead.waIdentifier) : (lead.source ?? "WhatsApp")}
          </p>
        </div>
        <div className="hidden items-center gap-3 sm:flex">
          <ToneLabel
            tone={tone}
            handlerLabel={
              conversation.pausedBy
                ? conversation.pausedBy.id === user.id
                  ? "You're handling"
                  : `${conversation.pausedBy.name.split(" ")[0]} is handling`
                : undefined
            }
          />
          <StatusBadge status={lead.status} />
        </div>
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
            takingOver={takeOver.isPending}
            resuming={resume.isPending}
            error={lockError}
            onTakeOver={() => {
              resume.reset();
              takeOver.mutate();
            }}
            onResume={() => {
              takeOver.reset();
              resume.mutate();
            }}
          />
        </div>

        {messages.isPending ? (
          <TimelineSkeleton />
        ) : messages.isError && !messages.data ? (
          <div className="flex-1 p-4">
            <ErrorState
              title="Couldn't load messages"
              error={messages.error}
              onRetry={() => void messages.refetch()}
              retrying={messages.isRefetching}
            />
          </div>
        ) : (
          <Timeline
            messages={messages.data ?? []}
            events={events.data ?? []}
            outbox={outbox}
            currentUserId={user.id}
            canRetry={canRetry}
            onRetryMessage={(id) => retryMessage.mutate(id)}
            retryingMessageId={retryMessage.isPending ? (retryMessage.variables ?? null) : null}
            onRetryOutbox={retry}
            onDiscardOutbox={discard}
          />
        )}

        <ReplyComposer
          enabled={canReply}
          disabledReason={disabledReason}
          optedOut={isOptedOut(lead.status)}
          onSend={send}
          takeOver={
            can("conversation:takeover") && !conversation.pausedBy
              ? {
                  label: conversation.isAutomationPaused ? "Take over" : "Pause AI & take over",
                  loading: takeOver.isPending,
                  disabled: resume.isPending,
                  onClick: () => {
                    resume.reset();
                    takeOver.mutate();
                  },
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
        />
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
