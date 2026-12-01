import { describe, expect, it } from "vitest";
import { followUpPresets } from "./follow-up-presets";

const local = (d: Date) =>
  `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()} ${d.getHours()}:${String(d.getMinutes()).padStart(2, "0")}`;

describe("followUpPresets", () => {
  it("offers in 2 hours, tomorrow, in 3 days and next Monday", () => {
    // Saturday 28 Nov 2026, 15:07
    const presets = followUpPresets(new Date(2026, 10, 28, 15, 7));
    expect(presets.map((p) => [p.key, local(p.date)])).toEqual([
      ["in2h", "2026-11-28 17:15"],
      ["tomorrow", "2026-11-29 9:00"],
      ["in3days", "2026-12-1 9:00"],
      ["nextMonday", "2026-11-30 9:00"],
    ]);
  });

  it("rounds up across the hour and keeps exact quarter hours", () => {
    expect(local(followUpPresets(new Date(2026, 10, 28, 15, 50))[0]!.date)).toBe("2026-11-28 18:00");
    expect(local(followUpPresets(new Date(2026, 10, 28, 15, 30))[0]!.date)).toBe("2026-11-28 17:30");
  });

  it("means the following week when today is Monday", () => {
    const monday = new Date(2026, 10, 30, 10, 0);
    expect(local(followUpPresets(monday)[3]!.date)).toBe("2026-12-7 9:00");
  });
});
