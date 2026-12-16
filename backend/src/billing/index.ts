// Prices, spending and the monthly limit.
//
// Skillboost doesn't charge per message and Baileys sends are free, so these are ESTIMATES of what
// the same messages cost on Meta's official API (the PRD's published Nigeria rates, in kobo, at
// about 1,500 naira to the dollar). They let a business see and cap what a broadcast would cost.
import { Prisma } from "../generated/prisma/client.js";
import type { CostCategory } from "../generated/prisma/enums.js";
import { prisma } from "../db/prisma.js";
import { membersWith, notifyUsers } from "../notifications/index.js";

export const PRICES: { category: CostCategory; unitMinor: number; note: string }[] = [
  { category: "AUTO_REPLY", unitMinor: 0, note: "Free inside the 24-hour window" },
  { category: "STAFF_REPLY", unitMinor: 0, note: "Free inside the 24-hour window" },
  { category: "FOLLOW_UP", unitMinor: 1300, note: "Utility template, only outside the 24-hour window" },
  { category: "BROADCAST", unitMinor: 8600, note: "Marketing template" },
  { category: "TEMPLATE", unitMinor: 1300, note: "Other templates" },
];

export const priceOf = (category: CostCategory) => PRICES.find((p) => p.category === category)!.unitMinor;

/** [start, end) of a "YYYY-MM" month in UTC; defaults to the current month. */
export function monthRange(month?: string, now = new Date()): { month: string; start: Date; end: Date } {
  const m = month && /^\d{4}-(0[1-9]|1[0-2])$/.test(month) ? month : now.toISOString().slice(0, 7);
  const [y, mo] = m.split("-").map(Number);
  return { month: m, start: new Date(Date.UTC(y, mo - 1, 1)), end: new Date(Date.UTC(y, mo, 1)) };
}

export async function spentInMonth(businessId: string, month?: string): Promise<number> {
  const { start, end } = monthRange(month);
  const r = await prisma.message.aggregate({ _sum: { costMinor: true }, where: { businessId, direction: "OUTBOUND", createdAt: { gte: start, lt: end } } });
  return r._sum.costMinor ?? 0;
}

export async function billingSummary(businessId: string, month?: string) {
  const { month: m, start, end } = monthRange(month);
  const settings = await prisma.businessSettings.findUniqueOrThrow({ where: { businessId } });
  const [groups, daily] = await Promise.all([
    prisma.message.groupBy({
      by: ["costCategory"],
      where: { businessId, direction: "OUTBOUND", costCategory: { not: null }, createdAt: { gte: start, lt: end } },
      _count: { _all: true },
      _sum: { costMinor: true },
    }),
    prisma.$queryRaw<{ date: string; cost: bigint }[]>(Prisma.sql`
      SELECT to_char(("createdAt" AT TIME ZONE ${settings.timezone}), 'YYYY-MM-DD') AS date, COALESCE(SUM("costMinor"), 0) AS cost
      FROM "Message"
      WHERE "businessId" = ${businessId} AND direction = 'OUTBOUND' AND "createdAt" >= ${start} AND "createdAt" < ${end} AND "costMinor" > 0
      GROUP BY 1 ORDER BY 1`),
  ]);
  const by = new Map(groups.map((g) => [g.costCategory, g]));
  const byCategory = PRICES.map((p) => ({
    category: p.category,
    messages: by.get(p.category)?._count._all ?? 0,
    costMinor: by.get(p.category)?._sum.costMinor ?? 0,
  }));
  return {
    month: m,
    currency: settings.currency,
    spentMinor: byCategory.reduce((n, c) => n + c.costMinor, 0),
    limitMinor: settings.spendLimitMinor,
    limitAction: settings.spendLimitAction,
    byCategory,
    prices: PRICES,
    daily: daily.map((d) => ({ date: d.date, costMinor: Number(d.cost) })),
  };
}

/** Tell the owner and managers when this month's spend passes 80% and 100% of the limit (once each). */
export async function checkSpendLimit(businessId: string): Promise<void> {
  const settings = await prisma.businessSettings.findUniqueOrThrow({ where: { businessId } });
  const limit = settings.spendLimitMinor;
  if (!limit) return;
  const spent = await spentInMonth(businessId);
  const { start } = monthRange();
  for (const [pct, text] of [
    [100, `You've reached your monthly spending limit of ${format(limit, settings.currency)}`],
    [80, `You've used 80% of your monthly spending limit of ${format(limit, settings.currency)}`],
  ] as const) {
    if (spent < (limit * pct) / 100) continue;
    const already = await prisma.notification.findFirst({ where: { businessId, type: "SPEND_LIMIT", text, createdAt: { gte: start } } });
    if (!already) {
      const users = [...new Set([...(await membersWith(businessId, "billing:view")), ...(await membersWith(businessId, "members:manage"))])];
      await notifyUsers(businessId, users, { type: "SPEND_LIMIT", text });
    }
    return; // the highest threshold reached is enough
  }
}

const format = (minor: number, currency: string) => `${currency === "NGN" ? "₦" : currency + " "}${(minor / 100).toLocaleString("en-NG", { maximumFractionDigits: 2 })}`;
