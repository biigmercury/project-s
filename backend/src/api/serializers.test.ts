import { describe, expect, it } from "vitest";
import { displayState, followUpState } from "./serializers.js";

const at = (iso: string) => new Date(iso);

describe("displayState", () => {
  const c = (mode: "AUTO" | "HUMAN" | "NEEDS_PERSON", status: string, closed = false) =>
    displayState({ mode, closedAt: closed ? new Date() : null, lead: { status: status as never } });

  it("puts 'needs a person' above everything", () => expect(c("NEEDS_PERSON", "CONVERTED", true)).toBe("NEEDS_PERSON"));
  it("shows person handling", () => expect(c("HUMAN", "ENGAGED")).toBe("PERSON_HANDLING"));
  it("shows closed", () => expect(c("AUTO", "ENGAGED", true)).toBe("CLOSED"));
  it("shows converted", () => expect(c("AUTO", "CONVERTED")).toBe("CONVERTED"));
  it("groups lost and opted-out", () => {
    expect(c("AUTO", "LOST")).toBe("LOST");
    expect(c("AUTO", "OPTED_OUT")).toBe("LOST");
  });
  it("defaults to auto-replying", () => expect(c("AUTO", "NEW")).toBe("AUTO_REPLYING"));
});

describe("followUpState", () => {
  const now = at("2026-12-01T14:00:00");
  it("none without a date", () => expect(followUpState(null, now)).toBe("NONE"));
  it("overdue once the day has passed", () => expect(followUpState(at("2026-11-30T09:00:00"), now)).toBe("OVERDUE"));
  it("due today, even if the time passed", () => expect(followUpState(at("2026-12-01T09:00:00"), now)).toBe("DUE_TODAY"));
  it("due tomorrow", () => expect(followUpState(at("2026-12-02T09:00:00"), now)).toBe("DUE_TOMORROW"));
  it("due later", () => expect(followUpState(at("2026-12-05T09:00:00"), now)).toBe("DUE_LATER"));
});
