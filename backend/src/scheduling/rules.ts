// Rules shared by scheduled follow-ups and broadcasts: who may be messaged, and when.
import { prisma } from "../db/prisma.js";
import { isOpen, localTime, type WeeklyHours } from "../matching/hours.js";

export const IGNORED_LIMIT = 3;

/** The line every business-started message carries so people can opt out. */
export function withStopLine(text: string, stopLine: string): string {
  return /\bstop\b/i.test(text) ? text : `${text.trimEnd()}\n\n${stopLine}`;
}

/** Why a lead can't be sent an automated message, or null when they can. */
export function leadBlockReason(lead: { optIn: string; status: string; noWhatsApp: boolean }): string | null {
  if (lead.optIn === "OPTED_OUT" || lead.status === "OPTED_OUT") return "They opted out of messages";
  if (lead.optIn !== "OPTED_IN") return "They haven't opted in to messages from you";
  if (lead.noWhatsApp) return "This number isn't on WhatsApp";
  if (lead.status === "CONVERTED") return "They already converted";
  if (lead.status === "LOST") return "They're marked as lost";
  return null;
}

/**
 * Three business-started messages in a row with no reply: stop sending them automated ones.
 * Counts follow-ups and broadcasts sent since the customer last wrote.
 */
export async function isIgnored(conversationId: string): Promise<boolean> {
  const lastInbound = await prisma.message.findFirst({
    where: { conversationId, direction: "INBOUND" },
    orderBy: { createdAt: "desc" },
    select: { createdAt: true },
  });
  const count = await prisma.message.count({
    where: {
      conversationId,
      direction: "OUTBOUND",
      sendState: "SENT",
      costCategory: { in: ["FOLLOW_UP", "BROADCAST"] },
      ...(lastInbound ? { createdAt: { gt: lastInbound.createdAt } } : {}),
    },
  });
  return count >= IGNORED_LIMIT;
}

interface HoursSettings {
  timezone: string;
  businessHoursEnabled: boolean;
  businessHours: unknown;
}

/** The first moment at or after `from` when the business is open (15-minute steps, up to 8 days; later if it never opens). */
export function nextOpen(from: Date, s: HoursSettings): Date {
  if (!s.businessHoursEnabled) return from;
  const hours = s.businessHours as WeeklyHours;
  if (isOpen(from, s.timezone, hours)) return from;
  for (let i = 1; i <= 8 * 96; i++) {
    const t = new Date(from.getTime() + i * 15 * 60_000);
    if (isOpen(t, s.timezone, hours)) return t;
  }
  // Never open this week: look again in 8 days rather than sending out of hours.
  return new Date(from.getTime() + 8 * 86_400_000);
}

/** Start of the business's current day, as a Date. */
export function startOfLocalDay(now: Date, timeZone: string): Date {
  const { minutes } = localTime(now, timeZone);
  const sinceMidnight = minutes * 60_000 + now.getUTCSeconds() * 1000 + now.getUTCMilliseconds();
  return new Date(now.getTime() - sinceMidnight);
}

/** Midnight at the start of tomorrow, in the business's time zone. */
export function startOfNextLocalDay(now: Date, timeZone: string): Date {
  return new Date(startOfLocalDay(now, timeZone).getTime() + 24 * 3_600_000);
}
