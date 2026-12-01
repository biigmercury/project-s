import { describe, expect, it } from "vitest";
import { makeItem } from "@/test/fixtures";
import { followUpGroupKey, groupFollowUps } from "./group-follow-ups";

const now = new Date(2026, 10, 28, 15, 0); // Sat 28 Nov 2026, 15:00 local
const at = (day: number, hour: number) => new Date(2026, 10, day, hour, 0).toISOString();

describe("followUpGroupKey", () => {
  it("buckets by local calendar day", () => {
    expect(followUpGroupKey(at(28, 14), now)).toBe("overdue"); // earlier today
    expect(followUpGroupKey(at(27, 18), now)).toBe("overdue");
    expect(followUpGroupKey(at(28, 23), now)).toBe("today");
    expect(followUpGroupKey(at(29, 0), now)).toBe("tomorrow");
    expect(followUpGroupKey(at(29, 23), now)).toBe("tomorrow");
    expect(followUpGroupKey(at(30, 9), now)).toBe("week");
    expect(followUpGroupKey(new Date(2026, 11, 5, 9).toISOString(), now)).toBe("week"); // 7 days
    expect(followUpGroupKey(new Date(2026, 11, 6, 9).toISOString(), now)).toBe("later");
  });
});

describe("groupFollowUps", () => {
  it("keeps API order inside groups, orders groups, and drops empty ones", () => {
    const items = [
      makeItem({ id: "a", followUpDueAt: at(27, 9) }),
      makeItem({ id: "b", followUpDueAt: at(28, 9) }),
      makeItem({ id: "c", followUpDueAt: at(28, 18) }),
      makeItem({ id: "d", followUpDueAt: new Date(2026, 11, 20, 9).toISOString() }),
      makeItem({ id: "e", followUpDueAt: null }),
    ];
    const groups = groupFollowUps(items, now);
    expect(groups.map((g) => [g.label, g.items.map((i) => i.lead.id)])).toEqual([
      ["Overdue", ["a", "b"]],
      ["Today", ["c"]],
      ["Later", ["d"]],
    ]);
  });

  it("returns nothing for an empty queue", () => {
    expect(groupFollowUps([], now)).toEqual([]);
  });
});
