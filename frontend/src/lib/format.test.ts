import { describe, expect, it } from "vitest";
import { formatWaiting } from "./format";

describe("formatWaiting", () => {
  const now = new Date("2026-11-28T12:00:00.000Z");
  const ago = (minutes: number) => new Date(now.getTime() - minutes * 60_000).toISOString();

  it.each([
    [0, "under 1 min"],
    [-5, "under 1 min"], // clock skew: never negative
    [14, "14 min"],
    [60, "1 h"],
    [125, "2 h 5 min"],
    [60 * 24, "1 day"],
    [60 * 24 * 3 + 7, "3 days"],
  ])("%i minutes → %s", (minutes, expected) => {
    expect(formatWaiting(ago(minutes), now)).toBe(expected);
  });
});

describe("plainPreview", () => {
  it("drops WhatsApp markers and line breaks for one-line previews", async () => {
    const { plainPreview } = await import("./format");
    expect(plainPreview("*Hi, thanks for your interest.*\n\n*Cost: N70,000*\n_soon_ ~old~")).toBe(
      "Hi, thanks for your interest. Cost: N70,000 soon old",
    );
    expect(plainPreview("snake_case_name stays")).toBe("snake_case_name stays");
  });
});
