import { describe, expect, it } from "vitest";
import {
  DEFAULT_FILTERS,
  hasActiveFilters,
  parseFilters,
  serializeFilters,
  toLeadListQuery,
  validateDateRange,
  type LeadFilters,
} from "./lead-filters";

const parse = (qs: string) => parseFilters(new URLSearchParams(qs));
const localIso = (y: number, m: number, d: number) => new Date(y, m - 1, d).toISOString();

describe("parseFilters", () => {
  it("returns defaults for an empty URL", () => {
    expect(parse("")).toEqual(DEFAULT_FILTERS);
  });

  it("reads every filter", () => {
    expect(parse("status=NEW,ENGAGED&assignee=me&attention=needs_human&date=7d&q=ngozi")).toEqual({
      ...DEFAULT_FILTERS,
      statuses: ["NEW", "ENGAGED"],
      assignee: "me",
      attention: "needs_human",
      date: "7d",
      q: "ngozi",
    });
  });

  it("drops unknown or duplicate statuses and bad values", () => {
    const f = parse("status=NEW,BOGUS,NEW&attention=yes&date=forever&from=27-11-2026&to=2026-11-30");
    expect(f.statuses).toEqual(["NEW"]);
    expect(f.attention).toBeNull();
    expect(f.date).toBe("any");
    expect(f.from).toBe("");
    expect(f.to).toBe("2026-11-30");
  });

  it("caps the search at 100 characters", () => {
    expect(parse(`q=${"a".repeat(150)}`).q).toHaveLength(100);
  });
});

describe("serializeFilters", () => {
  it("round-trips through parseFilters", () => {
    const filters: LeadFilters = {
      statuses: ["FOLLOW_UP"],
      assignee: "unassigned",
      attention: "needs_human",
      date: "custom",
      from: "2026-11-01",
      to: "2026-11-27",
      q: "wedding",
    };
    expect(parse(serializeFilters(filters))).toEqual(filters);
  });

  it("leaves out defaults, blank search and from/to without a custom range", () => {
    expect(serializeFilters({ ...DEFAULT_FILTERS, q: "   ", from: "2026-11-01" })).toBe("");
    expect(hasActiveFilters(DEFAULT_FILTERS)).toBe(false);
    expect(hasActiveFilters({ ...DEFAULT_FILTERS, assignee: "me" })).toBe(true);
  });
});

describe("validateDateRange", () => {
  it("rejects a start after the end", () => {
    const f = { ...DEFAULT_FILTERS, date: "custom" as const, from: "2026-11-10", to: "2026-11-01" };
    expect(validateDateRange(f)).toMatch(/start date/);
    expect(validateDateRange({ ...f, to: "2026-11-10" })).toBeNull();
  });
});

describe("toLeadListQuery", () => {
  const now = new Date(2026, 10, 28, 15, 30); // 28 Nov 2026, 15:30 local

  it("maps filters to API fields and trims the search", () => {
    expect(
      toLeadListQuery({ ...DEFAULT_FILTERS, statuses: ["NEW"], assignee: "me", attention: "needs_human", q: " ada " }, now),
    ).toEqual({ statuses: ["NEW"], assignee: "me", attention: "needs_human", search: "ada" });
  });

  it("snaps presets to local midnight", () => {
    expect(toLeadListQuery({ ...DEFAULT_FILTERS, date: "today" }, now).activityFrom).toBe(localIso(2026, 11, 28));
    expect(toLeadListQuery({ ...DEFAULT_FILTERS, date: "7d" }, now).activityFrom).toBe(localIso(2026, 11, 22));
    expect(toLeadListQuery({ ...DEFAULT_FILTERS, date: "30d" }, now).activityFrom).toBe(localIso(2026, 10, 30));
  });

  it("makes the custom end date inclusive", () => {
    const q = toLeadListQuery({ ...DEFAULT_FILTERS, date: "custom", from: "2026-11-01", to: "2026-11-27" }, now);
    expect(q.activityFrom).toBe(localIso(2026, 11, 1));
    expect(q.activityTo).toBe(localIso(2026, 11, 28));
  });

  it("ignores an invalid custom range", () => {
    const q = toLeadListQuery({ ...DEFAULT_FILTERS, date: "custom", from: "2026-11-27", to: "2026-11-01" }, now);
    expect(q.activityFrom).toBeUndefined();
    expect(q.activityTo).toBeUndefined();
  });
});
