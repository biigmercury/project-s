"use client";

import { useMemo, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { CalendarCheck, Undo2 } from "lucide-react";
import type { AssigneeFilter } from "@/lib/api/contract";
import { describeError } from "@/lib/api/errors";
import type { LeadListItem } from "@/lib/api/types";
import { cn } from "@/lib/cn";
import { displayLeadName } from "@/lib/format";
import { useCurrentUser, useWorkspace } from "@/lib/session/session-context";
import { markFollowUpDone, snoozeFollowUp } from "@/features/follow-ups/follow-up-actions";
import { groupFollowUps } from "@/features/follow-ups/group-follow-ups";
import { useFollowUpQueue } from "@/features/follow-ups/use-follow-ups";
import { useUpdateAnyLead } from "@/features/leads/use-leads";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState, ErrorState } from "@/components/ui/states";
import { FollowUpRow } from "@/components/follow-ups/follow-up-row";

type Scope = "mine" | "all" | "unassigned";

const NOTICE_MS = 10_000;

const SCOPES: { value: Scope; label: string }[] = [
  { value: "mine", label: "Mine" },
  { value: "all", label: "Everyone" },
  { value: "unassigned", label: "Unassigned" },
];

const ASSIGNEE: Record<Scope, AssigneeFilter | undefined> = {
  mine: "me",
  all: undefined,
  unassigned: "unassigned",
};

const EMPTY: Record<Scope, { title: string; description: string }> = {
  mine: {
    title: "No follow-ups for you",
    description: "Leads you own with a follow-up date show here, soonest first.",
  },
  all: {
    title: "No follow-ups scheduled",
    description: "Set a lead to Follow-up with an owner and due date, and it shows here.",
  },
  unassigned: {
    title: "Every follow-up has an owner",
    description: "Leads with a due date but no owner would show here.",
  },
};

function parseScope(value: string | null): Scope {
  return value === "all" || value === "unassigned" ? value : "mine";
}

/** Follow-up queue (FR-11): manual follow-ups grouped by due day, soonest first. */
export function FollowUpsView() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const scope = parseScope(searchParams.get("who"));
  const user = useCurrentUser();
  const { can } = useWorkspace();
  const canEdit = can("lead:update");

  const queue = useFollowUpQueue(ASSIGNEE[scope]);
  const updateLead = useUpdateAnyLead();
  const [notice, setNotice] = useState<{ text: string; undo: (() => void) | null } | null>(null);
  const noticeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // The notice hides after 10s, but not while the pointer or keyboard focus is on it.
  function pauseNotice() {
    if (noticeTimer.current) clearTimeout(noticeTimer.current);
  }
  function resumeNotice() {
    pauseNotice();
    noticeTimer.current = setTimeout(() => setNotice(null), NOTICE_MS);
  }
  function showNotice(text: string, undo: (() => void) | null) {
    setNotice({ text, undo });
    resumeNotice();
  }

  function runAction(item: LeadListItem, kind: "done" | "snooze") {
    const name = displayLeadName(item.lead);
    const leadId = item.lead.id;
    const { change, undo } = kind === "done" ? markFollowUpDone(item.lead) : snoozeFollowUp(item.lead);
    setNotice(null);
    updateLead.mutate(
      { leadId, input: change },
      {
        onSuccess: () =>
          showNotice(
            kind === "done" ? `Follow-up with ${name} marked done.` : `Follow-up with ${name} moved back a day.`,
            () =>
              updateLead.mutate(
                { leadId, input: undo },
                { onSuccess: () => showNotice(`Restored the follow-up with ${name}.`, null) },
              ),
          ),
        onError: (error) => showNotice(`Couldn't update ${name}. ${describeError(error)}`, null),
      },
    );
  }

  const busyFor = (leadId: string): "done" | "snooze" | null => {
    if (!updateLead.isPending || updateLead.variables?.leadId !== leadId) return null;
    return "followUpDueAt" in updateLead.variables.input && updateLead.variables.input.followUpDueAt === null
      ? "done"
      : "snooze";
  };
  const items = useMemo(() => queue.data?.pages.flatMap((page) => page.items) ?? [], [queue.data]);
  // Group against the last fetch time (refreshed every poll) rather than reading the clock in render.
  const groups = useMemo(
    () => groupFollowUps(items, new Date(queue.dataUpdatedAt)),
    [items, queue.dataUpdatedAt],
  );
  const overdue = groups.find((g) => g.key === "overdue")?.items.length ?? 0;

  function setScope(next: Scope) {
    router.replace(next === "mine" ? pathname : `${pathname}?who=${next}`, { scroll: false });
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-medium tracking-tight md:text-[1.75rem]">Follow-ups</h1>
          <p className="mt-1 text-sm text-ink-muted">
            Manual follow-ups, soonest first. Nothing is sent automatically.
          </p>
        </div>
        {queue.isFetching && !queue.isPending ? (
          <span role="status" className="text-xs text-ink-subtle">
            Updating…
          </span>
        ) : null}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div role="group" aria-label="Whose follow-ups" className="glass-dark flex w-fit gap-1 rounded-full p-1">
          {SCOPES.map((option) => (
            <button
              key={option.value}
              type="button"
              aria-pressed={scope === option.value}
              onClick={() => setScope(option.value)}
              className={cn(
                "h-9 rounded-full px-4 text-sm font-medium transition-colors",
                scope === option.value ? "bg-ink text-canvas shadow-sm" : "text-ink-muted hover:text-ink",
              )}
            >
              {option.label}
            </button>
          ))}
        </div>
        {!queue.isPending && items.length > 0 ? (
          <p className="text-sm text-ink-muted">
            {items.length} {items.length === 1 ? "follow-up" : "follow-ups"}
            {overdue > 0 ? (
              <>
                {" · "}
                <span className="font-medium text-danger-text">{overdue} overdue</span>
              </>
            ) : null}
          </p>
        ) : null}
      </div>

      {/* Always mounted so screen readers announce the text when it appears. */}
      <div role="status" className={cn(!notice && "sr-only")}>
        {notice ? (
          <div
            onPointerEnter={pauseNotice}
            onPointerLeave={resumeNotice}
            onFocus={pauseNotice}
            onBlur={resumeNotice}
            className="glass-dark flex items-center gap-3 rounded-full py-1.5 pr-1.5 pl-4 text-sm"
          >
            <p className="min-w-0 flex-1">{notice.text}</p>
            {notice.undo ? (
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  const undo = notice.undo;
                  setNotice(null);
                  undo?.();
                }}
                icon={<Undo2 className="size-4" aria-hidden />}
              >
                Undo
              </Button>
            ) : null}
          </div>
        ) : null}
      </div>

      {queue.isPending ? (
        <FollowUpsSkeleton />
      ) : queue.isError && !queue.data ? (
        <ErrorState
          title="Couldn't load follow-ups"
          error={queue.error}
          onRetry={() => void queue.refetch()}
          retrying={queue.isRefetching}
        />
      ) : groups.length === 0 ? (
        <EmptyState icon={CalendarCheck} title={EMPTY[scope].title} description={EMPTY[scope].description} />
      ) : (
        <div className="space-y-6">
          {groups.map((group) => (
            <section key={group.key} aria-labelledby={`group-${group.key}`} className="space-y-2">
              <h2
                id={`group-${group.key}`}
                className={cn(
                  "flex items-center gap-2 text-xs font-medium tracking-wide uppercase",
                  group.key === "overdue" ? "text-danger-text" : "text-ink-muted",
                )}
              >
                {group.label}
                <span className="rounded-full bg-surface-3 px-2 py-0.5 text-[11px] text-ink-muted tabular-nums">
                  {group.items.length}
                </span>
              </h2>
              <ul className="divide-y divide-line overflow-hidden rounded-card border border-line bg-surface-2">
                {group.items.map((item) => (
                  <li key={item.lead.id}>
                    <FollowUpRow
                      item={item}
                      group={group.key}
                      currentUserId={user.id}
                      actions={
                        canEdit
                          ? {
                              busy: busyFor(item.lead.id),
                              onDone: () => runAction(item, "done"),
                              onSnooze: () => runAction(item, "snooze"),
                            }
                          : undefined
                      }
                    />
                  </li>
                ))}
              </ul>
            </section>
          ))}
          {queue.hasNextPage ? (
            <div className="flex justify-center">
              <Button onClick={() => void queue.fetchNextPage()} loading={queue.isFetchingNextPage}>
                Load more
              </Button>
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
}

export function FollowUpsSkeleton() {
  return (
    <div role="status" className="space-y-2">
      <span className="sr-only">Loading follow-ups…</span>
      <Skeleton className="h-4 w-24" />
      <div className="divide-y divide-line rounded-card border border-line bg-surface-2" aria-hidden>
        {[0, 1, 2].map((i) => (
          <div key={i} className="flex items-center gap-3 px-5 py-4">
            <Skeleton className="size-10 rounded-full" />
            <div className="flex-1 space-y-2">
              <Skeleton className="h-4 w-40" />
              <Skeleton className="h-3 w-64" />
            </div>
            <Skeleton className="h-4 w-20" />
          </div>
        ))}
      </div>
    </div>
  );
}
