import type { LeadListItem } from "@/lib/api/types";
import { getCardTone, HANDOFF_REASON_LABEL } from "@/lib/domain/card-tone";
import { LEAD_STATUS_LABEL } from "@/lib/domain/lead-status";
import { formatWaIdentifier } from "@/lib/format";

/**
 * CSV for the lead export (lead:export). Message bodies are left out on
 * purpose: the export is for pipeline tracking, not a copy of conversations.
 */

const TONE_LABEL = {
  needs_human: "Needs a person",
  human_active: "Person handling",
  ongoing: "AI replying",
  won: "Converted",
  closed: "Closed",
} as const;

const COLUMNS: { header: string; value: (item: LeadListItem) => string | null }[] = [
  { header: "Name", value: ({ lead }) => lead.name },
  {
    // "234 803 000 0101": no leading "+", which spreadsheets read as a formula;
    // the spaces keep it text instead of a number in scientific notation.
    header: "WhatsApp number",
    value: ({ lead }) => formatWaIdentifier(lead.waIdentifier).replace(/^\+/, ""),
  },
  { header: "Status", value: ({ lead }) => LEAD_STATUS_LABEL[lead.status] },
  {
    header: "Conversation",
    value: ({ lead, conversation }) => TONE_LABEL[getCardTone(lead, conversation)],
  },
  {
    header: "Handoff reason",
    value: ({ conversation }) =>
      conversation?.isAutomationPaused && conversation.handoffReason
        ? HANDOFF_REASON_LABEL[conversation.handoffReason]
        : null,
  },
  { header: "Handled by", value: ({ conversation }) => conversation?.pausedBy?.name ?? null },
  { header: "Owner", value: ({ lead }) => lead.assignedUser?.name ?? null },
  { header: "Follow-up due", value: ({ lead }) => localDateTime(lead.followUpDueAt) },
  { header: "Notes", value: ({ lead }) => lead.notes },
  { header: "Source", value: ({ lead }) => lead.source },
  {
    header: "Last activity",
    value: ({ lead, conversation }) =>
      localDateTime(conversation?.lastMessage?.createdAt ?? lead.updatedAt),
  },
  { header: "Status set by", value: ({ lead }) => lead.statusChangedBy?.name ?? null },
  { header: "Status set at", value: ({ lead }) => localDateTime(lead.statusChangedAt) },
  { header: "First contact", value: ({ lead }) => localDateTime(lead.createdAt) },
];

/** "2026-11-28 14:05" in the viewer's time zone; spreadsheets sort it correctly. */
export function localDateTime(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/**
 * One CSV cell. Values starting with = + - @ (or tab / CR) get a leading
 * apostrophe so Excel and Sheets show them as text instead of running them as
 * formulas (CSV injection: a customer could type "=HYPERLINK(...)" as their name).
 */
export function csvCell(value: string | null | undefined): string {
  if (value === null || value === undefined || value === "") return "";
  let text = value;
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  if (/[",\r\n]/.test(text) || text !== text.trim()) text = `"${text.replace(/"/g, '""')}"`;
  return text;
}

/** Full file contents, with a UTF-8 BOM so Excel shows ₦ and accented names correctly. */
export function leadsToCsv(items: LeadListItem[]): string {
  const rows = [
    COLUMNS.map((c) => csvCell(c.header)).join(","),
    ...items.map((item) => COLUMNS.map((c) => csvCell(c.value(item))).join(",")),
  ];
  return `﻿${rows.join("\r\n")}\r\n`;
}

/** "leads-glow-skincare-lagos-2026-11-28.csv" */
export function exportFileName(businessName: string, now: Date): string {
  const slug = businessName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  return `leads-${slug || "workspace"}-${localDateTime(now.toISOString())!.slice(0, 10)}.csv`;
}
