import { describe, expect, it } from "vitest";
import { contactsFromGrid, detectKind, parseCsvRows, parseVcf } from "./parse.js";
import { normalizePhone } from "./phone.js";

describe("normalizePhone", () => {
  it.each([
    ["08030000101", "+2348030000101"],
    ["0803 000 0101", "+2348030000101"],
    ["+234 803 000 0101", "+2348030000101"],
    ["2348030000101", "+2348030000101"],
    ["8030000101", "+2348030000101"],
    ["(0803) 000-0101", "+2348030000101"],
    ["00447911123456", "+447911123456"],
    ["+14155552671", "+14155552671"],
    ["2.348030000101e12", "+2348030000101"],
  ])("%s -> %s", (input, expected) => expect(normalizePhone(input)).toBe(expected));

  it.each(["", "abc", "123", "0803", "+234803", "2348030", "+0123456789"])("rejects %j", (input) => expect(normalizePhone(input)).toBeNull());
});

describe("csv", () => {
  it("handles quotes, semicolons and BOM", () => {
    const rows = parseCsvRows('﻿Name;Phone\r\n"Okafor, Ada";08030000101\r\n"He said ""hi""";08030000102\r\n');
    expect(rows).toEqual([["Name", "Phone"], ["Okafor, Ada", "08030000101"], ['He said "hi"', "08030000102"]]);
  });

  it("finds columns by header, whatever the order", () => {
    const out = contactsFromGrid([["Notes", "WhatsApp Number", "Full Name"], ["x", "08030000101", "Ada"], ["", "", ""], ["y", "08030000102", ""]]);
    expect(out).toEqual([{ name: "Ada", phone: "08030000101" }, { name: "", phone: "08030000102" }]);
  });

  it("joins first and last names", () => {
    expect(contactsFromGrid([["First Name", "Last Name", "Mobile"], ["Ada", "Obi", "0803"]])).toEqual([{ name: "Ada Obi", phone: "0803" }]);
  });

  it("works with no header row", () => {
    expect(contactsFromGrid([["Ada", "08030000101"], ["Bola", "08030000102"]])).toEqual([
      { name: "Ada", phone: "08030000101" },
      { name: "Bola", phone: "08030000102" },
    ]);
  });
});

describe("vcf", () => {
  it("reads names and the first phone", () => {
    const vcf = "BEGIN:VCARD\nVERSION:3.0\nFN:Ada Obi\nTEL;TYPE=CELL:+234 803 000 0101\nTEL:08099999999\nEND:VCARD\nBEGIN:VCARD\nN:Bello;Tunde;;;\nTEL;type=pref:08030000102\nEND:VCARD\nBEGIN:VCARD\nFN:No Phone\nEND:VCARD";
    expect(parseVcf(vcf)).toEqual([{ name: "Ada Obi", phone: "+234 803 000 0101" }, { name: "Tunde Bello", phone: "08030000102" }]);
  });
});

it("detects file kinds", () => {
  expect(detectKind("A.CSV")).toBe("csv");
  expect(detectKind("x.xlsx")).toBe("xlsx");
  expect(detectKind("x.xls")).toBeNull();
  expect(detectKind("c.vcf")).toBe("vcf");
});
