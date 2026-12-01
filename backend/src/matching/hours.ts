// Business hours and lead-source rules. Pure functions.
import { normalize, containsPhrase } from "./matcher.js";

export type Day = "mon" | "tue" | "wed" | "thu" | "fri" | "sat" | "sun";
export type WeeklyHours = Partial<Record<Day, { open: string; close: string } | null>>;

const DAYS: Day[] = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];

/** Weekday and minutes since midnight in the business's time zone. */
export function localTime(date: Date, timeZone: string): { day: Day; minutes: number } {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  const day = get("weekday").toLowerCase().slice(0, 3) as Day;
  return { day: DAYS.includes(day) ? day : "mon", minutes: Number(get("hour")) * 60 + Number(get("minute")) };
}

const toMinutes = (hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + (m || 0);
};

/** True when `date` falls inside the opening hours. Overnight ranges (22:00-02:00) are supported. */
export function isOpen(date: Date, timeZone: string, hours: WeeklyHours): boolean {
  const { day, minutes } = localTime(date, timeZone);
  const today = hours[day];
  if (today) {
    const open = toMinutes(today.open);
    const close = toMinutes(today.close);
    if (open <= close ? minutes >= open && minutes < close : minutes >= open) return true;
  }
  // Tail of yesterday's overnight range.
  const yesterday = hours[DAYS[(DAYS.indexOf(day) + 6) % 7]];
  if (yesterday) {
    const open = toMinutes(yesterday.open);
    const close = toMinutes(yesterday.close);
    if (open > close && minutes < close) return true;
  }
  return false;
}

export function isValidTimeZone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat("en-GB", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

export interface SourceRule {
  phrase: string;
  source: string;
}

/** Lead source from the first message: ad referral first, then the business's phrase rules. */
export function detectSource(firstText: string, referral: string | null, rules: SourceRule[]): string | null {
  if (referral) return referral;
  const msg = normalize(firstText);
  const rule = rules.find((r) => containsPhrase(msg, r.phrase));
  return rule?.source ?? null;
}
