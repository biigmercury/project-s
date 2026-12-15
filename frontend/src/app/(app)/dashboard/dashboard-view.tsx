"use client";

import { useCallback, useMemo } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { SearchX } from "lucide-react";
import {
  DEFAULT_FILTERS,
  hasActiveFilters,
  parseFilters,
  serializeFilters,
  toConversationQuery,
  type LeadFilters,
} from "@/features/leads/lead-filters";
import { useConversationList, useConversationSummary, useNeedsHumanCount } from "@/features/conversations/use-conversations";
import { useMembers } from "@/features/leads/use-leads";
import { useContactLists } from "@/features/contacts/use-contacts";
import { useMyFollowUpsDue } from "@/features/follow-ups/use-follow-ups";
import { useCurrentUser, useWorkspace } from "@/lib/session/session-context";
import { Button } from "@/components/ui/button";
import { EmptyState, ErrorState } from "@/components/ui/states";
import { AttentionBanner } from "@/components/leads/attention-banner";
import { DashboardSummary } from "@/components/leads/dashboard-summary";
import { ExportLeadsButton } from "@/components/leads/export-leads-button";
import { LeadFilterBar } from "@/components/leads/lead-filter-bar";
import { LeadRows, LeadRowsSkeleton } from "@/components/leads/lead-grid";
import { moveFocus, useShortcut } from "@/lib/use-shortcut";
import { InstallAppCard } from "@/components/shell/install-app-card";
import { SetupBanner } from "@/components/onboarding/setup-banner";
import { SpendLimitBanner } from "@/components/billing/spend-limit-banner";

export function DashboardView() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const user = useCurrentUser();
  const { can } = useWorkspace();

  const filters = useMemo(() => parseFilters(new URLSearchParams(searchParams.toString())), [searchParams]);
  const query = useMemo(() => toConversationQuery(filters), [filters]);

  const setFilters = useCallback(
    (next: LeadFilters) => {
      const qs = serializeFilters(next);
      router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
    },
    [pathname, router],
  );

  const leads = useConversationList(query);
  const summary = useConversationSummary();
  const members = useMembers();
  const lists = useContactLists({ enabled: can("contacts:lists") });
  const attention = useNeedsHumanCount();
  const myFollowUps = useMyFollowUpsDue({ enabled: can("followup:view") });

  const items = useMemo(() => leads.data?.pages.flatMap((page) => page.items) ?? [], [leads.data]);
  const filtered = hasActiveFilters(filters);
  // j/k walk the lead cards in reading order; Enter opens the focused one.
  useShortcut("j", () => moveFocus("[data-lead-card]", 1));
  useShortcut("k", () => moveFocus("[data-lead-card]", -1));
  const showNeedsHuman = () => setFilters({ ...filters, attention: "needs_human" });

  return (
    <div className="reveal-children mx-auto max-w-[1600px] space-y-6">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 space-y-1.5">
          <h1 className="font-display text-2xl font-medium tracking-tight md:text-[1.75rem]">
            Leads &amp; conversations
          </h1>
          <DashboardSummary
            needsHuman={attention.data}
            followUps={myFollowUps}
            onShowNeedsHuman={showNeedsHuman}
          />
        </div>
        <div className="flex shrink-0 items-center gap-3 pt-1">
          {leads.isFetching && !leads.isPending ? (
            <span role="status" className="hidden text-xs text-ink-subtle sm:inline">
              Updating…
            </span>
          ) : null}
          <ExportLeadsButton status={filters.status} />
        </div>
      </div>

      {attention.data ? (
        <AttentionBanner
          count={attention.data.count}
          hasMore={attention.data.hasMore}
          oldestWaitingSince={attention.data.oldestWaitingSince}
          active={filters.attention === "needs_human"}
          onShow={showNeedsHuman}
          onClear={() => setFilters({ ...filters, attention: null })}
        />
      ) : null}

      <SetupBanner />
      <SpendLimitBanner />
      <InstallAppCard />

      <LeadFilterBar
        filters={filters}
        onChange={setFilters}
        members={members.data}
        currentUserId={user.id}
        statusCounts={summary.data?.statusCounts}
        total={summary.data?.total}
        lists={lists.data}
      />

      {leads.isPending ? (
        <LeadRowsSkeleton />
      ) : leads.isError && items.length === 0 ? (
        <ErrorState
          title="Couldn't load leads"
          error={leads.error}
          onRetry={() => void leads.refetch()}
          retrying={leads.isRefetching}
        />
      ) : items.length === 0 ? (
        filtered ? (
          <EmptyState
            icon={SearchX}
            title="No leads match these filters"
            description="Try a different status, owner, opt-in, list or time range."
            action={
              <Button onClick={() => setFilters(DEFAULT_FILTERS)}>
                Clear filters
              </Button>
            }
          />
        ) : (
          <EmptyState
            title="No leads yet"
            description="When a customer messages your connected WhatsApp number, they'll appear here automatically."
          />
        )
      ) : (
        <section aria-labelledby="leads-heading" className="space-y-4">
          {/* Keeps heading levels in order for screen readers (h1 → h2 → card h3s). */}
          <h2 id="leads-heading" className="sr-only">
            Leads
          </h2>
          {leads.isError ? (
            <p role="alert" className="rounded-xl bg-danger-soft px-4 py-2 text-sm text-danger-text">
              Couldn&apos;t refresh. Showing the last loaded results.
            </p>
          ) : null}
          <LeadRows items={items} currentUserId={user.id} />
          {leads.hasNextPage ? (
            <div className="flex justify-center">
              <Button onClick={() => void leads.fetchNextPage()} loading={leads.isFetchingNextPage}>
                Load more
              </Button>
            </div>
          ) : null}
        </section>
      )}
    </div>
  );
}
