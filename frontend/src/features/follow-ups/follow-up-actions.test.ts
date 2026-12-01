import { describe, expect, it } from "vitest";
import { makeLead } from "@/test/fixtures";
import { markFollowUpDone, snoozeFollowUp } from "./follow-up-actions";

const due = "2026-11-28T10:00:00.000Z";

describe("markFollowUpDone", () => {
  it("clears the date and keeps the status when it isn't Follow-up", () => {
    expect(markFollowUpDone(makeLead({ status: "ENGAGED", followUpDueAt: due }))).toEqual({
      change: { followUpDueAt: null },
      undo: { followUpDueAt: due },
    });
  });

  it("moves a Follow-up lead back to Engaged, and undo restores both", () => {
    expect(markFollowUpDone(makeLead({ status: "FOLLOW_UP", followUpDueAt: due }))).toEqual({
      change: { followUpDueAt: null, status: "ENGAGED" },
      undo: { followUpDueAt: due, status: "FOLLOW_UP" },
    });
  });
});

describe("snoozeFollowUp", () => {
  it("adds a day to a future due date", () => {
    const now = new Date("2026-11-28T08:00:00.000Z");
    expect(snoozeFollowUp(makeLead({ followUpDueAt: due }), now).change.followUpDueAt).toBe(
      "2026-11-29T10:00:00.000Z",
    );
  });

  it("counts from now when overdue", () => {
    const now = new Date("2026-11-28T12:30:00.000Z");
    const result = snoozeFollowUp(makeLead({ followUpDueAt: due }), now);
    expect(result.change.followUpDueAt).toBe("2026-11-29T12:30:00.000Z");
    expect(result.undo.followUpDueAt).toBe(due);
  });
});
