// Workspaces and their members (FR-01, FR-02).
import { Router } from "express";
import { z } from "zod";
import { prisma } from "../../db/prisma.js";
import { publish } from "../../realtime/events.js";
import { me, requireAuth, requireMember, requirePermission } from "../auth.js";
import { ctx, parse } from "../http.js";
import { perUser } from "../rateLimit.js";

export const businessesRouter = Router();

/** A new workspace with default settings and the given user as its owner. */
export async function createBusinessWithOwner(userId: string, name: string) {
  return prisma.business.create({
    data: {
      name,
      slug: await uniqueSlug(name),
      settings: { create: {} },
      connection: { create: {} },
      memberships: { create: { userId, role: "OWNER" } },
    },
  });
}

function slugify(name: string): string {
  return (
    name
      .normalize("NFKD")
      .replace(/[̀-ͯ]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 40) || "business"
  );
}

async function uniqueSlug(name: string): Promise<string> {
  const base = slugify(name);
  for (let i = 0; i < 50; i++) {
    const slug = i === 0 ? base : `${base}-${i + 1}`;
    if (!(await prisma.business.findUnique({ where: { slug } }))) return slug;
  }
  return `${base}-${Date.now().toString(36)}`;
}


const settingsEdit = requirePermission("settings:edit");

/** Create a workspace; the creator becomes its owner. */
businessesRouter.post("/", requireAuth, perUser("biz-create", 3_600_000, 5), async (req, res) => {
  const { name } = parse(z.object({ name: z.string().trim().min(2).max(80) }), req.body);
  const userId = req.auth!.userId;
  const business = await createBusinessWithOwner(userId, name);
  await prisma.auditLog.create({ data: { businessId: business.id, actorId: userId, action: "business.create" } });
  const session = await me(userId);
  res.status(201).json({
    business: session.businesses.find((b) => b.id === business.id),
    ...session,
  });
});

businessesRouter.get("/:businessId", requireAuth, requireMember(), async (req, res) => {
  const { businessId, role, permissions } = ctx(req);
  const b = await prisma.business.findUniqueOrThrow({ where: { id: businessId } });
  res.json({ id: b.id, name: b.name, slug: b.slug, role, permissions, createdAt: b.createdAt });
});

businessesRouter.patch("/:businessId", requireAuth, requireMember(), settingsEdit, async (req, res) => {
  const { businessId, userId } = ctx(req);
  const { name } = parse(z.object({ name: z.string().trim().min(2).max(80) }), req.body);
  const b = await prisma.business.update({ where: { id: businessId }, data: { name } });
  await prisma.auditLog.create({ data: { businessId, actorId: userId, action: "business.rename" } });
  publish(businessId, { type: "settings.updated" });
  res.json({ id: b.id, name: b.name, slug: b.slug });
});
