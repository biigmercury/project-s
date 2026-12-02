import { describe, expect, it } from "vitest";
import { chatFileName, exportFileName } from "./use-export-leads";

describe("export file names", () => {
  const now = new Date(2026, 11, 2, 9, 30);

  it("names a chat after the customer and their number", () => {
    expect(chatFileName("Ada Obi", "+234 803 123 4567", now)).toBe("chat-ada-obi-2348031234567-2026-12-02.csv");
  });

  it("drops accents, and falls back when there are no letters or no phone", () => {
    expect(chatFileName("Ọ̀ṣun Adé", null, now)).toBe("chat-osun-ade-2026-12-02.csv");
    expect(chatFileName("😊", "+2348031234567", now)).toBe("chat-customer-2348031234567-2026-12-02.csv");
  });

  it("keeps the workspace export name", () => {
    expect(exportFileName("Skillboost", now)).toBe("leads-skillboost-2026-12-02.csv");
  });
});
