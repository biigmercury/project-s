import { describe, expect, it } from "vitest";
import { detectSource, isOpen, isValidTimeZone, localTime, type WeeklyHours } from "./hours.js";

const weekdays: WeeklyHours = {
  mon: { open: "09:00", close: "17:00" },
  tue: { open: "09:00", close: "17:00" },
  wed: { open: "09:00", close: "17:00" },
  thu: { open: "09:00", close: "17:00" },
  fri: { open: "09:00", close: "17:00" },
  sat: null,
  sun: null,
};

// 2026-12-01 is a Tuesday. Lagos is UTC+1 all year.
const utc = (iso: string) => new Date(`${iso}Z`);

describe("business hours", () => {
  it("reads local weekday and time", () => {
    expect(localTime(utc("2026-12-01T08:30:00"), "Africa/Lagos")).toEqual({ day: "tue", minutes: 9 * 60 + 30 });
  });
  it("open inside hours, closed outside", () => {
    expect(isOpen(utc("2026-12-01T08:00:00"), "Africa/Lagos", weekdays)).toBe(true); // 09:00 local
    expect(isOpen(utc("2026-12-01T07:59:00"), "Africa/Lagos", weekdays)).toBe(false); // 08:59 local
    expect(isOpen(utc("2026-12-01T16:00:00"), "Africa/Lagos", weekdays)).toBe(false); // 17:00 local: closing time
  });
  it("closed on days set to null", () => {
    expect(isOpen(utc("2026-12-05T10:00:00"), "Africa/Lagos", weekdays)).toBe(false); // Saturday
  });
  it("handles overnight ranges across midnight", () => {
    const night: WeeklyHours = { fri: { open: "20:00", close: "02:00" } };
    expect(isOpen(utc("2026-12-04T21:00:00"), "Africa/Lagos", night)).toBe(true); // Fri 22:00
    expect(isOpen(utc("2026-12-05T00:30:00"), "Africa/Lagos", night)).toBe(true); // Sat 01:30
    expect(isOpen(utc("2026-12-05T01:30:00"), "Africa/Lagos", night)).toBe(false); // Sat 02:30
  });
  it("validates time zones", () => {
    expect(isValidTimeZone("Africa/Lagos")).toBe(true);
    expect(isValidTimeZone("Mars/Olympus")).toBe(false);
  });
});

describe("detectSource", () => {
  const rules = [{ phrase: "instagram", source: "Instagram bio link" }, { phrase: "flyer", source: "Flyer" }];
  it("prefers the ad referral", () => expect(detectSource("saw it on instagram", "Facebook ad", rules)).toBe("Facebook ad"));
  it("matches the owner's phrase rules", () => expect(detectSource("Hi, I saw your Instagram page", null, rules)).toBe("Instagram bio link"));
  it("returns null when nothing matches", () => expect(detectSource("hello", null, rules)).toBeNull());
});
