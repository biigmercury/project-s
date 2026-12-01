import Link from "next/link";
import { AlarmClock, AlertCircle, Check, ChevronRight, StickyNote, UserRound } from "lucide-react";
import type { FollowUpItem } from "@/lib/api/types";
import { displayLeadName, formatFull, formatPhone, formatRelativeShort, formatTime } from "@/lib/format";
import { cn } from "@/lib/cn";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/leads/status-badge";
import type { FollowUpGroupKey } from "@/features/follow-ups/group-follow-ups";

const dayFormatter = new Intl.DateTimeFormat(undefined, { weekday: "short", day: "numeric", month: "short" });

/** "Overdue · 2h", "3:00 PM", "Thu 3 Dec · 10:00 AM". */
function dueLabel(dueAt: string, group: FollowUpGroupKey): string {
  if (group === "overdue") return `Overdue · ${formatRelativeShort(dueAt)}`;
  if (group === "today" || group === "tomorrow") return formatTime(dueAt);
  return `${dayFormatter.format(new Date(dueAt))} · ${formatTime(dueAt)}`;
}

interface FollowUpRowProps {
  item: FollowUpItem;
  group: FollowUpGroupKey;
  currentUserId: string;
  /** Row actions; left out for people who can't edit leads. */
  actions?: {
    busy: "done" | "snooze" | null;
    onDone: () => void;
    onSnooze: () => void;
  };
}

/**
 * One follow-up. The name links to the conversation and its hit area covers
 * the whole row; Done and Snooze sit above that link so they stay clickable.
 */
export function FollowUpRow({ item, group, currentUserId, actions }: FollowUpRowProps) {
  const lead = item;
  const conversationId = item.conversationId;
  const name = displayLeadName(lead);
  const overdue = group === "overdue";
  const owner = lead.assignee
    ? lead.assignee.id === currentUserId
      ? "You"
      : lead.assignee.name
    : "Unassigned";

  const due = (
    <time
      dateTime={lead.followUpDueAt ?? undefined}
      title={lead.followUpDueAt ? formatFull(lead.followUpDueAt) : undefined}
      className={cn(
        "inline-flex items-center gap-1 text-sm font-medium tabular-nums",
        overdue ? "text-danger-text" : "text-ink",
      )}
    >
      {overdue ? <AlertCircle className="size-3.5" aria-hidden /> : null}
      {lead.followUpDueAt ? dueLabel(lead.followUpDueAt, group) : null}
    </time>
  );
  const ownerLabel = (
    <span
      className={cn(
        "inline-flex items-center gap-1 text-xs",
        lead.assignee ? "text-ink-subtle" : "text-warning",
      )}
    >
      <UserRound className="size-3.5" aria-hidden />
      <span className="sr-only">Owner: </span>
      {owner}
    </span>
  );
  const actionButtons = actions ? (
    <div className="relative z-10 flex gap-1.5">
      <Button
        size="sm"
        variant="ghost"
        className="h-8 bg-surface-3/70 px-2.5 text-xs"
        onClick={actions.onSnooze}
        loading={actions.busy === "snooze"}
        disabled={actions.busy !== null}
        icon={<AlarmClock className="size-3.5" aria-hidden />}
        aria-label={`Snooze ${name} by 1 day`}
        title="Move the due date back by a day"
      >
        +1 day
      </Button>
      <Button
        size="sm"
        variant="ghost"
        className="h-8 bg-lime px-3 text-xs text-on-lime hover:bg-lime-strong hover:text-on-lime"
        onClick={actions.onDone}
        loading={actions.busy === "done"}
        disabled={actions.busy !== null}
        icon={<Check className="size-3.5" aria-hidden />}
        aria-label={`Mark follow-up with ${name} done`}
      >
        Done
      </Button>
    </div>
  ) : null;

  return (
    <div
      className={cn(
        "relative flex items-start gap-3 px-4 py-4 sm:px-5",
        overdue && "border-l-2 border-danger",
        conversationId && "transition-colors hover:bg-surface-3/60",
      )}
    >
      <Avatar name={name} src={lead.avatarUrl} seed={lead.id} />
      <div className="min-w-0 flex-1 space-y-1">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <h3 className="truncate font-medium">
            {conversationId ? (
              <Link
                href={`/conversations/${conversationId}`}
                prefetch={false}
                className="rounded-sm after:absolute after:inset-0 after:content-['']"
              >
                {name}
              </Link>
            ) : (
              name
            )}
          </h3>
          <StatusBadge status={lead.status} />
        </div>
        <p className="flex items-start gap-1.5 text-sm text-ink-muted">
          {lead.notes ? (
            <>
              <StickyNote className="mt-0.5 size-3.5 shrink-0" aria-hidden />
              <span className="line-clamp-2">
                <span className="sr-only">Note: </span>
                {lead.notes}
              </span>
            </>
          ) : (
            <span className="text-ink-subtle">No note. Add what needs doing in the lead details.</span>
          )}
        </p>
        <p className="text-xs text-ink-subtle">
          {[lead.name || lead.profileName ? formatPhone(lead.phone) : null, lead.interests.join(", ") || null]
            .filter(Boolean)
            .join(" · ") || (lead.source ?? "WhatsApp")}
        </p>
        {/* Phones: due date, owner and actions under the note, so the name gets the full width */}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 pt-1 sm:hidden">
          {due}
          {ownerLabel}
          {actionButtons ? <div className="basis-full">{actionButtons}</div> : null}
        </div>
      </div>
      <div className="hidden shrink-0 flex-col items-end gap-1.5 text-right sm:flex">
        {due}
        {ownerLabel}
        {actionButtons ? <div className="pt-1">{actionButtons}</div> : null}
      </div>
      {conversationId ? (
        <ChevronRight className="hidden size-4 shrink-0 self-center text-ink-subtle sm:block" aria-hidden />
      ) : null}
    </div>
  );
}
