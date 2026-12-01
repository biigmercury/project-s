import { describe, expect, it } from "vitest";
import { makeItem } from "@/test/fixtures";
import { computeInsights } from "./compute-insights";

const now = new Date(2026, 10, 28, 15, 0); // Sat 28 Nov 2026, 15:00 local
const daysAgo = (d: number, hour = 10) => new Date(2026, 10, 28 - d, hour, 0).toISOString();
const amara = { id: "usr_amara", name: "Amara Okafor" };

const items = [
  makeItem({ id: "a", createdAt: daysAgo(0), status: "NEW" }),
  makeItem({ id: "b", createdAt: daysAgo(1), status: "CONVERTED", assignedUser: amara }),
  makeItem({ id: "c", createdAt: daysAgo(3), status: "ENGAGED", followUpDueAt: daysAgo(1) }),
  makeItem(
    { id: "d", createdAt: daysAgo(6), status: "ENGAGED" },
    { isAutomationPaused: true, pausedBy: null, pausedAt: daysAgo(0, 9) },
  ),
  makeItem({ id: "e", createdAt: daysAgo(9), status: "LOST" }), // previous 7-day window
  makeItem({ id: "f", createdAt: daysAgo(10), status: "ENGAGED" }, { isAutomationPaused: true, pausedBy: amara }),
];

describe("computeInsights", () => {
  const result = computeInsights(items, "7d", now);

  it("counts new leads in the window and the window before", () => {
    expect(result.newLeads).toBe(4);
    expect(result.previousNewLeads).toBe(2);
  });

  it("works out conversion for leads that arrived in the window", () => {
    expect(result.converted).toBe(1);
    expect(result.conversionRate).toBe(0.25);
  });

  it("reports what needs doing now, across all leads", () => {
    expect(result.needsPersonNow).toBe(1);
    expect(result.oldestWaitingSince).toBe(daysAgo(0, 9));
    expect(result.overdueFollowUps).toBe(1);
    expect(result.openConversations).toEqual([
      { key: "waiting", label: "Needs a person", value: 1 },
      { key: "person", label: "Person handling", value: 1 },
      { key: "ai", label: "AI replying", value: 2 },
    ]);
  });

  it("makes one bar per day, oldest first", () => {
    expect(result.newLeadsOverTime.map((b) => b.value)).toEqual([1, 0, 0, 1, 0, 1, 1]);
  });

  it("splits by stage in pipeline order and by owner with Unassigned last", () => {
    expect(result.byStage.map((s) => [s.status, s.value])).toEqual([
      ["NEW", 1],
      ["ENGAGED", 2],
      ["FOLLOW_UP", 0],
      ["CONVERTED", 1],
      ["LOST", 0],
      ["OPTED_OUT", 0],
    ]);
    expect(result.byOwner).toEqual([
      { id: "usr_amara", label: "Amara Okafor", value: 1 },
      { id: null, label: "Unassigned", value: 3 },
    ]);
  });

  it("uses weekly bars past a month and has no previous window for all time", () => {
    const all = computeInsights(items, "90d", now);
    expect(all.newLeadsOverTime).toHaveLength(13);
    expect(all.newLeadsOverTime.reduce((sum, b) => sum + b.value, 0)).toBe(6);
    expect(computeInsights(items, "all", now).previousNewLeads).toBeNull();
  });

  it("handles an empty workspace", () => {
    const empty = computeInsights([], "30d", now);
    expect(empty.newLeads).toBe(0);
    expect(empty.conversionRate).toBeNull();
    expect(empty.newLeadsOverTime).toHaveLength(30);
  });
});
