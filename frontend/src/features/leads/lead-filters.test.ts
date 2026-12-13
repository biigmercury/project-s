import { describe, expect, it } from "vitest";
import { DEFAULT_FILTERS, hasActiveFilters, parseFilters, serializeFilters, toConversationQuery, type LeadFilters } from "./lead-filters";

const parse = (qs: string) => parseFilters(new URLSearchParams(qs));

describe("parseFilters", () => {
  it("returns defaults for an empty URL", () => {
    expect(parse("")).toEqual(DEFAULT_FILTERS);
  });

  it("reads every filter", () => {
    expect(parse("status=FOLLOW_UP&assignee=me&attention=needs_human&date=7d&q=ngozi&optIn=OPTED_IN&list=lst_1")).toEqual({
      status: "FOLLOW_UP",
      assignee: "me",
      attention: "needs_human",
      date: "7d",
      q: "ngozi",
      optIn: "OPTED_IN",
      listId: "lst_1",
    });
  });

  it("drops unknown values", () => {
    const f = parse("status=BOGUS&attention=yes&date=forever");
    expect(f.status).toBeNull();
    expect(f.attention).toBeNull();
    expect(f.date).toBe("any");
  });

  it("ignores an unknown opt-in value", () => {
    expect(parse("optIn=MAYBE").optIn).toBeNull();
  });

  it("caps the search at 100 characters", () => {
    expect(parse(`q=${"a".repeat(150)}`).q).toHaveLength(100);
  });
});

describe("serializeFilters", () => {
  it("round-trips through parseFilters", () => {
    const filters: LeadFilters = { status: "CONVERTED", assignee: "unassigned", attention: "needs_human", date: "30d", q: "data", optIn: "OPTED_IN", listId: "lst_1" };
    expect(parse(serializeFilters(filters))).toEqual(filters);
  });

  it("leaves out defaults and a blank search", () => {
    expect(serializeFilters({ ...DEFAULT_FILTERS, q: "   " })).toBe("");
    expect(hasActiveFilters(DEFAULT_FILTERS)).toBe(false);
    expect(hasActiveFilters({ ...DEFAULT_FILTERS, assignee: "me" })).toBe(true);
  });
});

describe("toConversationQuery", () => {
  it("maps filters to GET /conversations parameters", () => {
    expect(
      toConversationQuery({ status: "NEW", assignee: "me", attention: "needs_human", date: "today", q: " ada ", optIn: "UNKNOWN", listId: "lst_2" }),
    ).toEqual({ status: "NEW", assignee: "me", state: "NEEDS_PERSON", since: "today", search: "ada", optIn: "UNKNOWN", listId: "lst_2" });
    expect(toConversationQuery(DEFAULT_FILTERS)).toEqual({});
  });
});
