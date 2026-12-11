import type { ISODateString } from "@/lib/api/types";

const timeFormatter = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" });
const dayFormatter = new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short" });
const dayYearFormatter = new Intl.DateTimeFormat(undefined, {
  day: "numeric",
  month: "short",
  year: "numeric",
});
const fullFormatter = new Intl.DateTimeFormat(undefined, {
  weekday: "short",
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "numeric",
  minute: "2-digit",
});

function startOfDay(date: Date): number {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}

const DAY_MS = 24 * 60 * 60 * 1000;

/** "2:14 PM" today, "Yesterday", "27 Nov", or "27 Nov 2025" for other years. */
export function formatRelativeShort(iso: ISODateString, now: Date = new Date()): string {
  const date = new Date(iso);
  const diffDays = Math.round((startOfDay(now) - startOfDay(date)) / DAY_MS);
  if (diffDays === 0) return timeFormatter.format(date);
  if (diffDays === 1) return "Yesterday";
  if (date.getFullYear() === now.getFullYear()) return dayFormatter.format(date);
  return dayYearFormatter.format(date);
}

/** How long someone has been waiting: "under 1 min", "14 min", "2 h 5 min", "3 days". */
export function formatWaiting(sinceIso: ISODateString, now: Date = new Date()): string {
  const minutes = Math.max(0, Math.floor((now.getTime() - new Date(sinceIso).getTime()) / 60_000));
  if (minutes < 1) return "under 1 min";
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) {
    const rest = minutes % 60;
    return rest ? `${hours} h ${rest} min` : `${hours} h`;
  }
  const days = Math.floor(hours / 24);
  return `${days} ${days === 1 ? "day" : "days"}`;
}

export function formatTime(iso: ISODateString): string {
  return timeFormatter.format(new Date(iso));
}

export function formatFull(iso: ISODateString): string {
  return fullFormatter.format(new Date(iso));
}

/** Day separator label in the conversation timeline. */
export function formatDayHeading(iso: ISODateString, now: Date = new Date()): string {
  const date = new Date(iso);
  const diffDays = Math.round((startOfDay(now) - startOfDay(date)) / DAY_MS);
  if (diffDays === 0) return "Today";
  if (diffDays === 1) return "Yesterday";
  return date.getFullYear() === now.getFullYear()
    ? dayFormatter.format(date)
    : dayYearFormatter.format(date);
}

export function isSameDay(a: ISODateString, b: ISODateString): boolean {
  return startOfDay(new Date(a)) === startOfDay(new Date(b));
}

/** Due-date wording for follow-ups: "Overdue · 25 Nov", "Due today", "Due 30 Nov". */
export function formatDue(iso: ISODateString, now: Date = new Date()): {
  label: string;
  overdue: boolean;
} {
  const date = new Date(iso);
  const overdue = date.getTime() < now.getTime();
  const diffDays = Math.round((startOfDay(date) - startOfDay(now)) / DAY_MS);
  if (overdue) return { label: `Overdue · ${formatRelativeShort(iso, now)}`, overdue: true };
  if (diffDays === 0) return { label: `Due today · ${formatTime(iso)}`, overdue: false };
  if (diffDays === 1) return { label: "Due tomorrow", overdue: false };
  return { label: `Due ${dayFormatter.format(date)}`, overdue: false };
}

/**
 * Follow-up wording from the server's `followUpState`, so "overdue" means what
 * the backend means: the due day has passed (later the same day is "Due today").
 */
export function formatFollowUp(
  iso: ISODateString | null,
  state: import("@/lib/api/types").FollowUpState,
  now: Date = new Date(),
): { label: string; overdue: boolean } | null {
  if (!iso) return null;
  switch (state) {
    case "OVERDUE":
      return { label: `Overdue · ${formatRelativeShort(iso, now)}`, overdue: true };
    case "DUE_TODAY":
      return { label: `Due today · ${formatTime(iso)}`, overdue: false };
    case "DUE_TOMORROW":
      return { label: "Due tomorrow", overdue: false };
    case "DUE_LATER":
      return { label: `Due ${dayFormatter.format(new Date(iso))}`, overdue: false };
    case "NONE":
      return formatDue(iso, now);
  }
}

/**
 * Formats a WhatsApp identifier for display. Baileys reports numbers as digits
 * only (e.g. "2348031234567"); we add "+" and light grouping.
 */
/** "+234 803 000 0101" from digits-only "2348030000101"; null when there's no number. */
export function formatPhone(phone: string | null | undefined): string | null {
  if (!phone) return null;
  const digits = phone.replace(/\D/g, "");
  if (digits.length < 8) return `+${digits}`;
  const country = digits.length > 10 ? digits.slice(0, digits.length - 10) : "";
  const rest = digits.slice(country.length);
  const grouped = `${rest.slice(0, 3)} ${rest.slice(3, 6)} ${rest.slice(6)}`;
  return country ? `+${country} ${grouped}` : `+${grouped}`;
}

/** The backend's displayName (name, else WhatsApp name, else phone), formatted. */
export function displayLeadName(lead: { name: string | null; profileName: string | null; phone: string | null }): string {
  return lead.name?.trim() || lead.profileName?.trim() || formatPhone(lead.phone) || "Unknown customer";
}

export function initials(name: string): string {
  const parts = name.replace(/[^\p{L}\p{N}\s]/gu, "").trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "#";
  const first = parts[0]?.[0] ?? "";
  const last = parts.length > 1 ? (parts[parts.length - 1]?.[0] ?? "") : "";
  return (first + last).toUpperCase();
}

/** Converts an ISO string to the value format of <input type="datetime-local">. */
export function toDateTimeLocalValue(iso: ISODateString | null): string {
  if (!iso) return "";
  const date = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** Converts an <input type="datetime-local"> value (local time) to ISO, or null if empty/invalid. */
export function fromDateTimeLocalValue(value: string): ISODateString | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

/**
 * One-line preview of a WhatsApp-formatted message: drops the *bold*, _italic_
 * and ~strike~ markers and collapses line breaks ("*Cost:* N70,000" → "Cost: N70,000").
 */
export function plainPreview(text: string): string {
  return text
    .replace(/\*([^*\n]+)\*/g, "$1")
    .replace(/(^|\s)_([^_\n]+)_(?=\s|$)/g, "$1$2")
    .replace(/~([^~\n]+)~/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
}

/** Money in minor units (kobo for NGN) → "₦1,200" or "₦12.50". */
export function formatMoney(minor: number, currency = "NGN"): string {
  const major = minor / 100;
  return new Intl.NumberFormat("en-NG", {
    style: "currency",
    currency,
    minimumFractionDigits: Number.isInteger(major) ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(major);
}
