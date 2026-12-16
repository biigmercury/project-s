// Read contact files: CSV, Excel (.xlsx) and vCard (.vcf). Each gives rows of { name, phone }.
import { readSheet } from "read-excel-file/node";

export interface RawContact {
  name: string;
  phone: string;
}

export type FileKind = "csv" | "xlsx" | "vcf";

const PHONE_HEADERS = ["phone", "phonenumber", "mobile", "mobilenumber", "whatsapp", "whatsappnumber", "number", "tel", "telephone", "cell"];
const NAME_HEADERS = ["name", "fullname", "contactname", "customername", "firstname"];

export function detectKind(fileName: string): FileKind | null {
  const ext = fileName.toLowerCase().split(".").pop();
  if (ext === "csv" || ext === "txt") return "csv";
  if (ext === "xlsx") return "xlsx";
  if (ext === "vcf") return "vcf";
  return null;
}

/** Split CSV text into rows, handling quotes, escaped quotes, commas/semicolons/tabs and CRLF. */
export function parseCsvRows(text: string): string[][] {
  const src = text.replace(/^﻿/, "");
  const firstLine = src.split(/\r?\n/, 1)[0] ?? "";
  const delim = [",", ";", "\t"].map((d) => [d, firstLine.split(d).length] as const).sort((a, b) => b[1] - a[1])[0][0];
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"') {
        if (src[i + 1] === '"') (cell += '"'), i++;
        else quoted = false;
      } else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === delim) (row.push(cell), (cell = ""));
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && src[i + 1] === "\n") i++;
      row.push(cell);
      cell = "";
      if (row.some((c) => c.trim() !== "")) rows.push(row);
      row = [];
    } else cell += ch;
  }
  row.push(cell);
  if (row.some((c) => c.trim() !== "")) rows.push(row);
  return rows;
}

const key = (h: string) => h.toLowerCase().replace(/[^a-z]/g, "");

/** Turn a grid into contacts by finding the phone and name columns from the header row. */
export function contactsFromGrid(grid: unknown[][]): RawContact[] {
  if (grid.length === 0) return [];
  const cells = (r: unknown[]) => r.map((c) => (c === null || c === undefined ? "" : String(c).trim()));
  const header = cells(grid[0]).map(key);
  let phoneCol = header.findIndex((h) => PHONE_HEADERS.includes(h));
  let nameCol = header.findIndex((h) => NAME_HEADERS.includes(h));
  let start = 1;
  if (phoneCol === -1) {
    // No recognisable header: use the first column that looks like phone numbers, and treat row 1 as data.
    const first = cells(grid[0]);
    phoneCol = first.findIndex((c) => /^\+?[\d\s()\-.]{7,}$/.test(c));
    if (phoneCol === -1) phoneCol = grid.length > 1 ? cells(grid[1]).findIndex((c) => /^\+?[\d\s()\-.]{7,}$/.test(c)) : -1;
    if (phoneCol === -1) return [];
    start = /^\+?[\d\s()\-.]{7,}$/.test(first[phoneCol] ?? "") ? 0 : 1;
    nameCol = first.findIndex((_, i) => i !== phoneCol);
    if (nameCol === -1) nameCol = -2;
  }
  // "First name" + "Last name" columns are joined.
  const last = header.findIndex((h) => h === "lastname" || h === "surname");
  const out: RawContact[] = [];
  for (const r of grid.slice(start)) {
    const c = cells(r);
    const phone = c[phoneCol] ?? "";
    if (!phone && !(nameCol >= 0 && c[nameCol])) continue;
    let name = nameCol >= 0 ? (c[nameCol] ?? "") : "";
    if (last >= 0 && c[last] && last !== nameCol) name = `${name} ${c[last]}`.trim();
    out.push({ name, phone });
  }
  return out;
}

/** vCard: one contact per BEGIN:VCARD block; the first TEL becomes the phone. */
export function parseVcf(text: string): RawContact[] {
  const unfolded = text.replace(/\r?\n[ \t]/g, "");
  const out: RawContact[] = [];
  for (const block of unfolded.split(/BEGIN:VCARD/i).slice(1)) {
    let name = "";
    let phone = "";
    for (const line of block.split(/\r?\n/)) {
      const m = /^([A-Za-z]+)(?:;[^:]*)?:(.*)$/.exec(line.trim());
      if (!m) continue;
      const prop = m[1].toUpperCase();
      if (prop === "FN") name = m[2].trim();
      else if (prop === "N" && !name) name = m[2].split(";").filter(Boolean).reverse().join(" ").trim();
      else if (prop === "TEL" && !phone) phone = m[2].trim();
    }
    if (phone) out.push({ name, phone });
  }
  return out;
}

export async function parseContacts(kind: FileKind, data: Buffer): Promise<RawContact[]> {
  if (kind === "vcf") return parseVcf(data.toString("utf8"));
  if (kind === "csv") return contactsFromGrid(parseCsvRows(data.toString("utf8")));
  const grid = (await readSheet(data)) as unknown[][];
  return contactsFromGrid(grid);
}
