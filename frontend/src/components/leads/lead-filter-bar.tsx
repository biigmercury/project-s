"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Search, SlidersHorizontal, X } from "lucide-react";
import type { LeadStatus, WorkspaceMember } from "@/lib/api/types";
import { LEAD_STATUSES, LEAD_STATUS_SHORT_LABEL } from "@/lib/domain/lead-status";
import { cn } from "@/lib/cn";
import { useOverflowFade } from "@/lib/use-overflow-fade";
import {
  DEFAULT_FILTERS,
  hasActiveFilters,
  validateDateRange,
  type DatePreset,
  type LeadFilters,
} from "@/features/leads/lead-filters";
import { Button } from "@/components/ui/button";

interface LeadFilterBarProps {
  filters: LeadFilters;
  onChange: (filters: LeadFilters) => void;
  members: WorkspaceMember[] | undefined;
  currentUserId: string;
}

const DATE_OPTIONS: { value: DatePreset; label: string }[] = [
  { value: "any", label: "Any time" },
  { value: "today", label: "Today" },
  { value: "7d", label: "Last 7 days" },
  { value: "30d", label: "Last 30 days" },
  { value: "custom", label: "Custom range" },
];

const SEARCH_DEBOUNCE_MS = 300;
const DESKTOP_QUERY = "(min-width: 768px)";

/** Glass controls (dark frosted pill) shared by the search, dropdowns and dates. */
const glassControl =
  "glass-dark h-11 min-w-0 rounded-full text-sm text-ink transition-colors";
const selectClass = `${glassControl} w-full cursor-pointer px-4 md:w-auto`;
/** Visible label in the phone sheet, screen-reader only on desktop. */
const sheetLabel = "text-xs font-medium text-ink-muted md:sr-only";

const dayFormatter = new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short" });

/**
 * Desktop: search, dropdowns and status pills inline.
 * Phones: search plus a Filters button; the rest opens in a bottom sheet, and
 * active filters show as removable chips so the lead cards start near the top.
 * The controls are rendered once and only change layout, so ids stay unique.
 */
export function LeadFilterBar({ filters, onChange, members, currentUserId }: LeadFilterBarProps) {
  const ids = {
    search: useId(),
    assignee: useId(),
    date: useId(),
    from: useId(),
    to: useId(),
    rangeError: useId(),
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

  const rangeError = validateDateRange(filters);

  function toggleStatus(status: LeadStatus) {
    const statuses = filters.statuses.includes(status)
      ? filters.statuses.filter((s) => s !== status)
      : [...filters.statuses, status];
    onChange({ ...filters, statuses });
  }

  const assigneeLabel = (value: string): string => {
    if (value === "me") return "Assigned to me";
    if (value === "unassigned") return "Unassigned";
    return members?.find((m) => m.id === value)?.name ?? "Owner";
  };

  const dateLabel = (): string => {
    if (filters.date !== "custom") return DATE_OPTIONS.find((o) => o.value === filters.date)?.label ?? "";
    const fmt = (iso: string) => dayFormatter.format(new Date(`${iso}T00:00:00`));
    if (filters.from && filters.to) return `${fmt(filters.from)} – ${fmt(filters.to)}`;
    if (filters.from) return `From ${fmt(filters.from)}`;
    if (filters.to) return `Until ${fmt(filters.to)}`;
    return "Custom range";
  };

  // Removable chips for the phone layout (search already shows in its own field).
  const chips: { key: string; label: string; remove: () => void }[] = [
    ...(filters.attention
      ? [{ key: "attention", label: "Needs a person", remove: () => onChange({ ...filters, attention: null }) }]
      : []),
    ...filters.statuses.map((status) => ({
      key: status,
      label: LEAD_STATUS_SHORT_LABEL[status],
      remove: () => toggleStatus(status),
    })),
    ...(filters.assignee
      ? [{ key: "assignee", label: assigneeLabel(filters.assignee), remove: () => onChange({ ...filters, assignee: null }) }]
      : []),
    ...(filters.date !== "any"
      ? [{ key: "date", label: dateLabel(), remove: () => onChange({ ...filters, date: "any", from: "", to: "" }) }]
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
              placeholder="Search name or number"
              maxLength={100}
              className={cn(glassControl, "w-full pr-4 pl-11 placeholder:text-ink-subtle")}
            />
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
              onChange={(event) =>
                onChange({ ...filters, date: event.target.value as DatePreset, from: "", to: "" })
              }
              className={selectClass}
            >
              {DATE_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>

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

          {filters.date === "custom" ? (
            <fieldset className="space-y-2 md:basis-full">
              <legend className="sr-only">Custom last-activity range</legend>
              <div className="grid grid-cols-2 gap-2 sm:flex sm:items-end">
                <div className="space-y-1">
                  <label htmlFor={ids.from} className="text-xs text-ink-muted">
                    From
                  </label>
                  <input
                    id={ids.from}
                    type="date"
                    value={filters.from}
                    onChange={(event) => onChange({ ...filters, from: event.target.value })}
                    aria-invalid={rangeError ? true : undefined}
                    aria-describedby={rangeError ? ids.rangeError : undefined}
                    className={cn(glassControl, "w-full px-4")}
                  />
                </div>
                <div className="space-y-1">
                  <label htmlFor={ids.to} className="text-xs text-ink-muted">
                    To
                  </label>
                  <input
                    id={ids.to}
                    type="date"
                    value={filters.to}
                    onChange={(event) => onChange({ ...filters, to: event.target.value })}
                    aria-invalid={rangeError ? true : undefined}
                    aria-describedby={rangeError ? ids.rangeError : undefined}
                    className={cn(glassControl, "w-full px-4")}
                  />
                </div>
              </div>
              {rangeError ? (
                <p id={ids.rangeError} className="text-sm text-danger-text">
                  {rangeError}
                </p>
              ) : null}
            </fieldset>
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
                pressed={filters.statuses.length === 0}
                onClick={() => onChange({ ...filters, statuses: [] })}
              />
              {LEAD_STATUSES.map((status) => (
                <StatusChip
                  key={status}
                  label={LEAD_STATUS_SHORT_LABEL[status]}
                  pressed={filters.statuses.includes(status)}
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
  pressed,
  onClick,
}: {
  label: string;
  pressed: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      onClick={onClick}
      className={cn(
        "h-9 shrink-0 rounded-full px-4 text-sm font-medium transition-colors",
        pressed ? "bg-ink text-canvas shadow-sm" : "text-ink-muted hover:text-ink",
      )}
    >
      {label}
    </button>
  );
}
