import { describe, expect, it } from "vitest";
import { makeFollowUp, makeLead } from "@/test/fixtures";
import { markFollowUpDone, snoozeFollowUp } from "./follow-up-actions";
import { groupFollowUps } from "./group-follow-ups";

const due = "2026-11-28T10:00:00.000Z";

describe("markFollowUpDone", () => {
  it("moves the lead back to Engaged, and undo restores Follow-up with its date", () => {
    expect(markFollowUpDone(makeLead({ status: "FOLLOW_UP", followUpDueAt: due }))).toEqual({
      change: { status: "ENGAGED" },
      undo: { status: "FOLLOW_UP", followUpDueAt: due },
    });
  });
});

describe("snoozeFollowUp", () => {
  it("adds a day to a future due date", () => {
    const now = new Date("2026-11-28T08:00:00.000Z");
    expect(snoozeFollowUp(makeLead({ followUpDueAt: due }), now).change.followUpDueAt).toBe("2026-11-29T10:00:00.000Z");
  });

  it("counts from now when overdue", () => {
    const now = new Date("2026-11-28T12:30:00.000Z");
    const result = snoozeFollowUp(makeLead({ followUpDueAt: due }), now);
    expect(result.change.followUpDueAt).toBe("2026-11-29T12:30:00.000Z");
    expect(result.undo.followUpDueAt).toBe(due);
  });
});

describe("groupFollowUps", () => {
  it("groups by the server's followUpState, keeps API order, drops empty groups", () => {
    const groups = groupFollowUps([
      makeFollowUp({ id: "a", followUpState: "OVERDUE" }),
      makeFollowUp({ id: "b", followUpState: "DUE_TODAY" }),
      makeFollowUp({ id: "c", followUpState: "OVERDUE" }),
      makeFollowUp({ id: "d", followUpState: "DUE_LATER" }),
    ]);
    expect(groups.map((g) => [g.label, g.items.map((i) => i.id)])).toEqual([
      ["Overdue", ["a", "c"]],
      ["Today", ["b"]],
      ["Later", ["d"]],
    ]);
  });

  it("returns nothing for an empty queue", () => {
    expect(groupFollowUps([])).toEqual([]);
  });
});
