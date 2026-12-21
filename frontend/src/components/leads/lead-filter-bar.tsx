"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Search, SlidersHorizontal, X } from "lucide-react";
import type { ContactList, LeadStatus, Member, OptInStatus } from "@/lib/api/types";
import { LEAD_STATUSES, LEAD_STATUS_SHORT_LABEL } from "@/lib/domain/lead-status";
import { cn } from "@/lib/cn";
import { ClearInputButton } from "@/components/ui/clear-input-button";
import { useOverflowFade } from "@/lib/use-overflow-fade";
import { DEFAULT_FILTERS, hasActiveFilters, type DatePreset, type LeadFilters } from "@/features/leads/lead-filters";
import { Button } from "@/components/ui/button";
import { SEARCH_SHORTCUT_ATTR } from "@/lib/use-shortcut";

interface LeadFilterBarProps {
  filters: LeadFilters;
  onChange: (filters: LeadFilters) => void;
  members: Member[] | undefined;
  currentUserId: string;
  /** Leads per status (GET /conversations/summary), shown on the status pills. */
  statusCounts?: Record<LeadStatus, number>;
  total?: number;
  /** Contact lists; the list filter only shows when the role can see lists. */
  lists?: ContactList[];
}

const OPT_IN_OPTIONS: { value: OptInStatus; label: string }[] = [
  { value: "OPTED_IN", label: "Opted in" },
  { value: "UNKNOWN", label: "No opt-in" },
  { value: "OPTED_OUT", label: "Opted out" },
];

const DATE_OPTIONS: { value: DatePreset; label: string }[] = [
  { value: "any", label: "Any time" },
  { value: "today", label: "Today" },
  { value: "7d", label: "Last 7 days" },
  { value: "30d", label: "Last 30 days" },
];

const SEARCH_DEBOUNCE_MS = 300;
const DESKTOP_QUERY = "(min-width: 768px)";

/** Glass controls (dark frosted pill) shared by the search, dropdowns and dates. */
const glassControl =
  "glass-dark h-11 min-w-0 rounded-full text-sm pointer-coarse:text-base text-ink transition-colors";
const selectClass = `${glassControl} w-full cursor-pointer px-4 md:w-auto`;
/** Visible label in the phone sheet, screen-reader only on desktop. */
const sheetLabel = "text-xs font-medium text-ink-muted md:sr-only";

/**
 * Desktop: search, dropdowns and status pills inline.
 * Phones: search plus a Filters button; the rest opens in a bottom sheet, and
 * active filters show as removable chips so the lead cards start near the top.
 * The controls are rendered once and only change layout, so ids stay unique.
 */
export function LeadFilterBar({ filters, onChange, members, currentUserId, statusCounts, total, lists }: LeadFilterBarProps) {
  const ids = {
    search: useId(),
    assignee: useId(),
    date: useId(),
    optIn: useId(),
    list: useId(),
    sheetTitle: useId(),
  };
  const [searchDraft, setSearchDraft] = useState(filters.q);
  const [previousQ, setPreviousQ] = useState(filters.q);
  const [sentQ, setSentQ] = useState<string | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const filtersButtonRef = useRef<HTMLButtonElement>(null);
  const sheetTitleRef = useRef<HTMLHeadingElement>(null);
  const { ref: statusRef, style: statusFadeStyle } = useOverflowFade<HTMLDivElement>();

  // Sync the input when the URL changes from elsewhere (back button, "Clear filters"),
  // but not when the change is our own debounced update arriving late — that would
  // overwrite characters typed in the meantime.
  if (filters.q !== previousQ) {
    setPreviousQ(filters.q);
    if (filters.q !== sentQ) setSearchDraft(filters.q);
  }

  useEffect(() => {
    if (searchDraft === filters.q) return;
    const timer = setTimeout(() => {
      setSentQ(searchDraft);
      onChange({ ...filters, q: searchDraft });
    }, SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [searchDraft, filters, onChange]);

  // Sheet: focus its title, close on Escape or when the window grows to desktop
  // width, keep the page behind it from scrolling, and hand focus back on close.
  useEffect(() => {
    if (!sheetOpen) return;
    const button = filtersButtonRef.current;
    sheetTitleRef.current?.focus();
    const desktop = window.matchMedia(DESKTOP_QUERY);
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setSheetOpen(false);
    };
    const onResize = () => {
      if (desktop.matches) setSheetOpen(false);
    };
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    document.addEventListener("keydown", onKey);
    desktop.addEventListener("change", onResize);
    return () => {
      document.body.style.overflow = overflow;
      document.removeEventListener("keydown", onKey);
      desktop.removeEventListener("change", onResize);
      if (!desktop.matches) button?.focus();
    };
  }, [sheetOpen]);

  // One status at a time (GET /conversations takes a single status); tap again to clear.
  function toggleStatus(status: LeadStatus) {
    onChange({ ...filters, status: filters.status === status ? null : status });
  }

  const assigneeLabel = (value: string): string => {
    if (value === "me") return "Assigned to me";
    if (value === "unassigned") return "Unassigned";
    return members?.find((m) => m.id === value)?.name ?? "Owner";
  };

  const dateLabel = () => DATE_OPTIONS.find((o) => o.value === filters.date)?.label ?? "";

  // Removable chips for the phone layout (search already shows in its own field).
  const chips: { key: string; label: string; remove: () => void }[] = [
    ...(filters.attention
      ? [{ key: "attention", label: "Needs a person", remove: () => onChange({ ...filters, attention: null }) }]
      : []),
    ...(filters.status
      ? [{ key: "status", label: LEAD_STATUS_SHORT_LABEL[filters.status], remove: () => onChange({ ...filters, status: null }) }]
      : []),
    ...(filters.assignee
      ? [{ key: "assignee", label: assigneeLabel(filters.assignee), remove: () => onChange({ ...filters, assignee: null }) }]
      : []),
    ...(filters.date !== "any"
      ? [{ key: "date", label: dateLabel(), remove: () => onChange({ ...filters, date: "any" }) }]
      : []),
    ...(filters.optIn
      ? [{ key: "optIn", label: OPT_IN_OPTIONS.find((o) => o.value === filters.optIn)?.label ?? "", remove: () => onChange({ ...filters, optIn: null }) }]
      : []),
    ...(filters.listId
      ? [{ key: "list", label: lists?.find((l) => l.id === filters.listId)?.name ?? "List", remove: () => onChange({ ...filters, listId: null }) }]
      : []),
  ];

  return (
    <section aria-label="Filter leads" className="space-y-3">
      <div className="flex flex-col gap-3 md:flex-row md:flex-wrap md:items-center">
        <div className="flex gap-2 md:min-w-64 md:flex-1 lg:max-w-sm">
          <div className="relative flex-1">
            <label htmlFor={ids.search} className="sr-only">
              Search by name or WhatsApp number
            </label>
            <Search
              className="pointer-events-none absolute top-1/2 left-4 z-10 size-4 -translate-y-1/2 text-ink-muted"
              aria-hidden
            />
            <input
              id={ids.search}
              type="search"
              value={searchDraft}
              onChange={(event) => setSearchDraft(event.target.value)}
              placeholder="Name or number"
              maxLength={100}
              {...{ [SEARCH_SHORTCUT_ATTR]: "" }}
              aria-keyshortcuts="/"
              className={cn(glassControl, "w-full pr-10 pl-11 placeholder:text-ink-subtle [&::-webkit-search-cancel-button]:appearance-none")}
            />
            <ClearInputButton inputId={ids.search} value={searchDraft} onClear={() => setSearchDraft("")} />
          </div>
          <button
            ref={filtersButtonRef}
            type="button"
            onClick={() => setSheetOpen(true)}
            aria-haspopup="dialog"
            aria-expanded={sheetOpen}
            className={cn(glassControl, "relative inline-flex shrink-0 items-center gap-2 px-4 font-medium md:hidden")}
          >
            <SlidersHorizontal className="size-4" aria-hidden />
            Filters
            {chips.length > 0 ? (
              <span className="inline-flex min-w-5 items-center justify-center rounded-full bg-lime px-1.5 text-[11px] leading-5 font-semibold text-on-lime">
                {chips.length}
                <span className="sr-only"> active</span>
              </span>
            ) : null}
          </button>
        </div>

        {sheetOpen ? (
          <div aria-hidden className="fixed inset-0 z-40 bg-black/60 md:hidden" onClick={() => setSheetOpen(false)} />
        ) : null}

        {/* Inline on desktop (display: contents); a bottom sheet on phones when open. */}
        <div
          role={sheetOpen ? "dialog" : undefined}
          aria-modal={sheetOpen || undefined}
          aria-labelledby={sheetOpen ? ids.sheetTitle : undefined}
          className={cn(
            "md:contents",
            sheetOpen
              ? "fixed inset-x-0 bottom-0 z-50 max-h-[85dvh] space-y-5 overflow-y-auto rounded-t-[2rem] border-t border-line-strong bg-surface-2 px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] shadow-2xl"
              : "hidden",
          )}
        >
          <div className="md:hidden">
            <span aria-hidden className="mx-auto mb-3 block h-1 w-10 rounded-full bg-line-strong" />
            <div className="flex items-center justify-between">
              <h2 id={ids.sheetTitle} ref={sheetTitleRef} tabIndex={-1} className="font-display text-xl font-medium outline-none">
                Filters
              </h2>
              <button
                type="button"
                onClick={() => setSheetOpen(false)}
                aria-label="Close filters"
                className="rounded-full p-2 text-ink-muted hover:bg-surface-3 hover:text-ink"
              >
                <X className="size-5" aria-hidden />
              </button>
            </div>
          </div>

          <div className="space-y-1.5 md:contents">
            <label htmlFor={ids.assignee} className={sheetLabel}>
              Owner
            </label>
            <select
              id={ids.assignee}
              value={filters.assignee ?? ""}
              onChange={(event) => onChange({ ...filters, assignee: event.target.value || null })}
              className={selectClass}
            >
              <option value="">Anyone</option>
              <option value="me">Assigned to me</option>
              <option value="unassigned">Unassigned</option>
              {members
                ?.filter((m) => m.id !== currentUserId)
                .map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
            </select>
          </div>

          <div className="space-y-1.5 md:contents">
            <label htmlFor={ids.date} className={sheetLabel}>
              Last activity
            </label>
            <select
              id={ids.date}
              value={filters.date}
              onChange={(event) => onChange({ ...filters, date: event.target.value as DatePreset })}
              className={selectClass}
            >
              {DATE_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5 md:contents">
            <label htmlFor={ids.optIn} className={sheetLabel}>
              Opt-in
            </label>
            <select
              id={ids.optIn}
              value={filters.optIn ?? ""}
              onChange={(event) => onChange({ ...filters, optIn: (event.target.value || null) as OptInStatus | null })}
              className={selectClass}
            >
              <option value="">Any opt-in</option>
              {OPT_IN_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>

          {lists?.length ? (
            <div className="space-y-1.5 md:contents">
              <label htmlFor={ids.list} className={sheetLabel}>
                Contact list
              </label>
              <select
                id={ids.list}
                value={filters.listId ?? ""}
                onChange={(event) => onChange({ ...filters, listId: event.target.value || null })}
                className={selectClass}
              >
                <option value="">Any list</option>
                {lists.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.name}
                  </option>
                ))}
              </select>
            </div>
          ) : null}

          {hasActiveFilters(filters) ? (
            <Button
              variant="ghost"
              size="sm"
              icon={<X className="size-4" aria-hidden />}
              onClick={() => onChange(DEFAULT_FILTERS)}
              className="hidden md:inline-flex"
            >
              Clear filters
            </Button>
          ) : null}

          <div className="space-y-1.5 md:basis-full">
            <p className={sheetLabel} aria-hidden>
              Status
            </p>
            <div
              ref={statusRef}
              style={statusFadeStyle}
              role="group"
              aria-label="Status"
              className="glass-dark scrollbar-none flex flex-wrap gap-1 rounded-3xl p-1 md:w-fit md:max-w-full md:flex-nowrap md:overflow-x-auto md:rounded-full"
            >
              <StatusChip
                label="All"
                count={total}
                pressed={filters.status === null}
                onClick={() => onChange({ ...filters, status: null })}
              />
              {LEAD_STATUSES.map((status) => (
                <StatusChip
                  key={status}
                  label={LEAD_STATUS_SHORT_LABEL[status]}
                  count={statusCounts?.[status]}
                  pressed={filters.status === status}
                  onClick={() => toggleStatus(status)}
                />
              ))}
            </div>
          </div>

          <div className="flex gap-2 border-t border-line pt-4 md:hidden">
            <Button
              variant="ghost"
              className="flex-1"
              disabled={!hasActiveFilters({ ...filters, q: "" })}
              onClick={() => onChange({ ...DEFAULT_FILTERS, q: filters.q })}
            >
              Clear all
            </Button>
            <Button variant="primary" className="flex-1" onClick={() => setSheetOpen(false)}>
              Show leads
            </Button>
          </div>
        </div>
      </div>

      {chips.length > 0 ? (
        <ul aria-label="Active filters" className="flex flex-wrap gap-2 md:hidden">
          {chips.map((chip) => (
            <li key={chip.key}>
              <button
                type="button"
                onClick={chip.remove}
                aria-label={`Remove filter: ${chip.label}`}
                className="glass-dark inline-flex h-8 items-center gap-1.5 rounded-full pr-2 pl-3 text-xs font-medium text-ink"
              >
                {chip.label}
                <X className="size-3.5 text-ink-muted" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}

function StatusChip({
  label,
  count,
  pressed,
  onClick,
}: {
  label: string;
  /** Leads in this status across the workspace; hidden until loaded. */
  count?: number;
  pressed: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      onClick={onClick}
      className={cn(
        "inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full px-4 text-sm font-medium transition-colors",
        pressed ? "bg-ink text-canvas shadow-sm" : "text-ink-muted hover:text-ink",
      )}
    >
      {label}
      {count !== undefined ? (
        <span className={cn("text-xs tabular-nums", pressed ? "text-canvas/70" : "text-ink-subtle")}>
          {count}
          <span className="sr-only"> leads</span>
        </span>
      ) : null}
    </button>
  );
}
