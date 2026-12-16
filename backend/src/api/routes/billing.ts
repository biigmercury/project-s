import { Router } from "express";
import { z } from "zod";
import { billingSummary, checkSpendLimit } from "../../billing/index.js";
import { prisma } from "../../db/prisma.js";
import { requirePermission } from "../auth.js";
import { badRequest, ctx, forbidden, parse } from "../http.js";

export const billingRouter = Router({ mergeParams: true });
billingRouter.use(requirePermission("billing:view"));

billingRouter.get("/", async (req, res) => {
  const { month } = parse(z.object({ month: z.string().optional() }), req.query);
  if (month && !/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) throw badRequest("month: Use the form 2026-11");
  res.json(await billingSummary(ctx(req).businessId, month));
});

// Only the owner decides how much the business may spend.
billingRouter.put("/limit", async (req, res) => {
  const { businessId, role, userId } = ctx(req);
  if (role !== "OWNER") throw forbidden("Only the owner can change the spending limit");
  const { limitMinor } = parse(z.object({ limitMinor: z.number().int().min(0).max(1_000_000_000_00).nullable() }), req.body);
  await prisma.businessSettings.update({ where: { businessId }, data: { spendLimitMinor: limitMinor } });
  await prisma.auditLog.create({ data: { businessId, actorId: userId, action: "billing.limit", target: String(limitMinor) } });
  await checkSpendLimit(businessId);
  res.json(await billingSummary(businessId));
});
