import { describe, expect, it } from "vitest";
import { makeItem } from "@/test/fixtures";
import { csvCell, exportFileName, leadsToCsv, localDateTime } from "./leads-csv";

describe("csvCell", () => {
  it("leaves plain text alone and blanks empty values", () => {
    expect(csvCell("Ngozi Adeyemi")).toBe("Ngozi Adeyemi");
    expect(csvCell(null)).toBe("");
    expect(csvCell(undefined)).toBe("");
    expect(csvCell("")).toBe("");
  });

  it("quotes commas, quotes, line breaks and edge spaces", () => {
    expect(csvCell("Lagos, Ikeja")).toBe('"Lagos, Ikeja"');
    expect(csvCell('She said "yes"')).toBe('"She said ""yes"""');
    expect(csvCell("line 1\nline 2")).toBe('"line 1\nline 2"');
    expect(csvCell(" padded ")).toBe('" padded "');
  });

  it.each(["=HYPERLINK(\"x\")", "+2348030000101", "-1+1", "@SUM(A1)", "\tcmd", "\rcmd"])(
    "neutralises formula-like value %j",
    (value) => {
      expect(csvCell(value).replace(/^"/, "").startsWith("'")).toBe(true);
    },
  );

  it("still quotes a neutralised value that needs quoting", () => {
    expect(csvCell("=1,2")).toBe("\"'=1,2\"");
  });
});

describe("leadsToCsv", () => {
  const csv = leadsToCsv([
    makeItem(
      { name: "=cmd", notes: "Wants 20 bundles, wedding on 14 Dec", assignedUser: { id: "u", name: "Tunde Bello" } },
      { isAutomationPaused: true, pausedBy: null, handoffReason: "PAYMENT" },
    ),
  ]);
  const [header, row] = csv.replace(/^﻿/, "").split("\r\n");

  it("starts with a BOM and uses CRLF with a trailing newline", () => {
    expect(csv.charCodeAt(0)).toBe(0xfeff);
    expect(csv.endsWith("\r\n")).toBe(true);
  });

  it("has the expected columns and no message bodies", () => {
    expect(header).toBe(
      "Name,WhatsApp number,Status,Conversation,Handoff reason,Handled by,Owner,Follow-up due,Notes,Source,Last activity,Status set by,Status set at,First contact",
    );
    expect(header).not.toMatch(/message/i);
  });

  it("writes a safe, readable row", () => {
    expect(row).toContain("'=cmd,");
    expect(row).toContain("234 803 000 0101"); // no "+"
    expect(row).toContain("Needs a person,Payment question,,Tunde Bello");
    expect(row).toContain('"Wants 20 bundles, wedding on 14 Dec"');
  });
});

describe("localDateTime / exportFileName", () => {
  it("formats in local time", () => {
    expect(localDateTime(new Date(2026, 10, 28, 9, 5).toISOString())).toBe("2026-11-28 09:05");
    expect(localDateTime(null)).toBeNull();
  });

  it("slugs the workspace name", () => {
    const now = new Date(2026, 10, 28, 9, 5);
    expect(exportFileName("Glow Skincare (Lagos)", now)).toBe("leads-glow-skincare-lagos-2026-11-28.csv");
    expect(exportFileName("!!!", now)).toBe("leads-workspace-2026-11-28.csv");
  });
});
