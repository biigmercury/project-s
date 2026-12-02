import { describe, expect, it } from "vitest";
import { getCardTone, STATE_ORDER, STATE_TITLE } from "./card-tone";

describe("getCardTone", () => {
  it("follows the backend's display state", () => {
    expect(getCardTone("NEEDS_PERSON")).toBe("needs_human");
    expect(getCardTone("PERSON_HANDLING")).toBe("human_active");
    expect(getCardTone("AUTO_REPLYING")).toBe("ongoing");
    expect(getCardTone("CONVERTED")).toBe("won");
    expect(getCardTone("LOST")).toBe("closed");
    expect(getCardTone("CLOSED")).toBe("closed");
  });
});

describe("rows", () => {
  it("lists every state once, most urgent first, with a plain title (no AI wording)", () => {
    expect(STATE_ORDER[0]).toBe("NEEDS_PERSON");
    expect(new Set(STATE_ORDER).size).toBe(6);
    expect(Object.values(STATE_TITLE).join(" ")).not.toMatch(/\bAI\b/);
  });
});
