/**
 * One-tap follow-up dates for the lead details panel. Pure, so they're easy to
 * test; all times are in the viewer's local time zone.
 */

export interface FollowUpPreset {
  key: "in2h" | "tomorrow" | "in3days" | "nextMonday";
  label: string;
  date: Date;
}

/** 09:00 is when most teams start replying. */
const MORNING_HOUR = 9;

function atMorning(base: Date, addDays: number): Date {
  return new Date(base.getFullYear(), base.getMonth(), base.getDate() + addDays, MORNING_HOUR, 0, 0, 0);
}

/** Two hours from now, rounded up to the next quarter hour. */
function inTwoHours(now: Date): Date {
  const date = new Date(now.getTime() + 2 * 60 * 60 * 1000);
  date.setSeconds(0, 0);
  const minutes = date.getMinutes();
  const rounded = Math.ceil(minutes / 15) * 15;
  date.setMinutes(rounded); // 60 rolls over to the next hour
  return date;
}

export function followUpPresets(now: Date = new Date()): FollowUpPreset[] {
  // Days until next Monday (1–7), so on a Monday it means the following week.
  const daysToMonday = ((8 - now.getDay()) % 7) || 7;
  return [
    { key: "in2h", label: "In 2 hours", date: inTwoHours(now) },
    { key: "tomorrow", label: "Tomorrow 9:00", date: atMorning(now, 1) },
    { key: "in3days", label: "In 3 days", date: atMorning(now, 3) },
    { key: "nextMonday", label: "Next Monday", date: atMorning(now, daysToMonday) },
  ];
}
