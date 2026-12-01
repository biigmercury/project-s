import { describe, expect, it } from "vitest";
import { getCardTone, needsHuman } from "./card-tone";

const amara = { id: "usr_amara", name: "Amara Okafor" };
const handedOff = { isAutomationPaused: true, pausedBy: null };
const takenOver = { isAutomationPaused: true, pausedBy: amara };
const aiReplying = { isAutomationPaused: false, pausedBy: null };

describe("getCardTone", () => {
  it("is grey (ongoing) while the AI replies", () => {
    expect(getCardTone({ status: "ENGAGED" }, aiReplying)).toBe("ongoing");
    expect(getCardTone({ status: "NEW" }, null)).toBe("ongoing");
  });

  it("is deep red when the AI handed off and nobody has claimed it", () => {
    expect(getCardTone({ status: "ENGAGED" }, handedOff)).toBe("needs_human");
  });

  it("puts 'needs a person' above converted and closed", () => {
    expect(getCardTone({ status: "CONVERTED" }, handedOff)).toBe("needs_human");
    expect(getCardTone({ status: "LOST" }, handedOff)).toBe("needs_human");
    expect(getCardTone({ status: "OPTED_OUT" }, handedOff)).toBe("needs_human");
  });

  it("shows the hand (human_active) when a person has taken over", () => {
    expect(getCardTone({ status: "FOLLOW_UP" }, takenOver)).toBe("human_active");
  });

  it("is lime for converted and muted for lost / opted out", () => {
    expect(getCardTone({ status: "CONVERTED" }, aiReplying)).toBe("won");
    expect(getCardTone({ status: "CONVERTED" }, takenOver)).toBe("won");
    expect(getCardTone({ status: "LOST" }, null)).toBe("closed");
    expect(getCardTone({ status: "OPTED_OUT" }, takenOver)).toBe("closed");
  });
});

describe("needsHuman", () => {
  it("is true only when paused with no person", () => {
    expect(needsHuman(handedOff)).toBe(true);
    expect(needsHuman(takenOver)).toBe(false);
    expect(needsHuman(aiReplying)).toBe(false);
    expect(needsHuman(null)).toBe(false);
  });
});
