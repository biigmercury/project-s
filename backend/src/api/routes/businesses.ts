// Workspaces and their members (FR-01, FR-02).
import { Router } from "express";
import { z } from "zod";
import { prisma } from "../../db/prisma.js";
import { publish } from "../../realtime/events.js";
import { hashPassword, me, passwordSchema, requireAuth, requireMember } from "../auth.js";
import { badRequest, conflict, ctx, forbidden, notFound, param, parse } from "../http.js";
import { perUser } from "../rateLimit.js";

export const businessesRouter = Router();
export const membersRouter = Router({ mergeParams: true });

const owner = requireMember("OWNER");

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

/** Create a workspace; the creator becomes its owner. */
businessesRouter.post("/", requireAuth, perUser("biz-create", 3_600_000, 5), async (req, res) => {
  const { name } = parse(z.object({ name: z.string().trim().min(2).max(80) }), req.body);
  const userId = req.auth!.userId;
  const business = await prisma.business.create({
    data: {
      name,
      slug: await uniqueSlug(name),
      settings: { create: {} },
      connection: { create: {} },
      memberships: { create: { userId, role: "OWNER" } },
    },
  });
  await prisma.auditLog.create({ data: { businessId: business.id, actorId: userId, action: "business.create" } });
  res.status(201).json({ business: { id: business.id, name: business.name, slug: business.slug, role: "OWNER" }, ...(await me(userId)) });
});

businessesRouter.get("/:businessId", requireAuth, requireMember(), async (req, res) => {
  const { businessId, role } = ctx(req);
  const b = await prisma.business.findUniqueOrThrow({ where: { id: businessId } });
  res.json({ id: b.id, name: b.name, slug: b.slug, role, createdAt: b.createdAt });
});

businessesRouter.patch("/:businessId", requireAuth, owner, async (req, res) => {
  const { businessId, userId } = ctx(req);
  const { name } = parse(z.object({ name: z.string().trim().min(2).max(80) }), req.body);
  const b = await prisma.business.update({ where: { id: businessId }, data: { name } });
  await prisma.auditLog.create({ data: { businessId, actorId: userId, action: "business.rename" } });
  publish(businessId, { type: "settings.updated" });
  res.json({ id: b.id, name: b.name, slug: b.slug });
});

// ---------------------------------------------------------------- members

const serializeMember = (m: { role: string; createdAt: Date; user: { id: string; name: string; email: string } }) => ({
  ...m.user,
  role: m.role,
  joinedAt: m.createdAt,
});

membersRouter.get("/", async (req, res) => {
  const { businessId } = ctx(req);
  const members = await prisma.membership.findMany({
    where: { businessId },
    include: { user: { select: { id: true, name: true, email: true } } },
    orderBy: { createdAt: "asc" },
  });
  res.json({ items: members.map(serializeMember) });
});

/**
 * Add a member. New people get an account with the password the owner sets
 * (share it with them; they can change it). Existing accounts are just added.
 */
membersRouter.post("/", owner, perUser("member-add", 3_600_000, 30), async (req, res) => {
  const { businessId, userId } = ctx(req);
  const body = parse(
    z.object({
      email: z.email(),
      name: z.string().trim().min(1).max(120),
      role: z.enum(["OWNER", "STAFF"]).default("STAFF"),
      password: passwordSchema.optional(),
    }),
    req.body,
  );
  const email = body.email.toLowerCase();
  let user = await prisma.user.findUnique({ where: { email } });
  if (user) {
    const existing = await prisma.membership.findUnique({ where: { businessId_userId: { businessId, userId: user.id } } });
    if (existing) throw conflict("This person is already a member");
  } else {
    if (!body.password) throw badRequest("password: set a starting password for the new account");
    user = await prisma.user.create({ data: { email, name: body.name, passwordHash: await hashPassword(body.password) } });
  }
  const membership = await prisma.membership.create({
    data: { businessId, userId: user.id, role: body.role },
    include: { user: { select: { id: true, name: true, email: true } } },
  });
  await prisma.auditLog.create({ data: { businessId, actorId: userId, action: "member.add", target: user.id } });
  res.status(201).json(serializeMember(membership));
});

async function ownerCount(businessId: string) {
  return prisma.membership.count({ where: { businessId, role: "OWNER" } });
}

async function loadMember(businessId: string, memberId: string) {
  const m = await prisma.membership.findUnique({
    where: { businessId_userId: { businessId, userId: memberId } },
    include: { user: { select: { id: true, name: true, email: true } } },
  });
  if (!m) throw notFound("Member not found");
  return m;
}

membersRouter.patch("/:userId", owner, async (req, res) => {
  const { businessId, userId } = ctx(req);
  const { role } = parse(z.object({ role: z.enum(["OWNER", "STAFF"]) }), req.body);
  const m = await loadMember(businessId, param(req, "userId"));
  if (m.role === "OWNER" && role === "STAFF" && (await ownerCount(businessId)) === 1) {
    throw conflict("A business needs at least one owner");
  }
  const updated = await prisma.membership.update({
    where: { id: m.id },
    data: { role },
    include: { user: { select: { id: true, name: true, email: true } } },
  });
  await prisma.auditLog.create({ data: { businessId, actorId: userId, action: "member.role", target: `${m.userId}:${role}` } });
  res.json(serializeMember(updated));
});

/** Remove a member: their leads become unassigned and chats they were handling go back to "needs a person". */
membersRouter.delete("/:userId", owner, async (req, res) => {
  const { businessId, userId } = ctx(req);
  const m = await loadMember(businessId, param(req, "userId"));
  if (m.role === "OWNER" && (await ownerCount(businessId)) === 1) throw conflict("A business needs at least one owner");

  const handling = await prisma.conversation.findMany({
    where: { businessId, mode: "HUMAN", takenOverById: m.userId },
    select: { id: true },
  });
  await prisma.$transaction([
    prisma.lead.updateMany({ where: { businessId, assigneeId: m.userId }, data: { assigneeId: null } }),
    prisma.conversation.updateMany({
      where: { id: { in: handling.map((c) => c.id) } },
      data: { mode: "NEEDS_PERSON", takenOverById: null, handoffReason: `${m.user.name} was removed from the team`, modeChangedAt: new Date() },
    }),
    prisma.conversationEvent.createMany({
      data: handling.map((c) => ({ conversationId: c.id, type: "HANDOFF_REQUESTED" as const, actorId: userId, detail: `${m.user.name} was removed from the team` })),
    }),
    prisma.membership.delete({ where: { id: m.id } }),
    // End the removed person's sessions.
    prisma.user.update({ where: { id: m.userId }, data: { tokenVersion: { increment: 1 } } }),
    prisma.auditLog.create({ data: { businessId, actorId: userId, action: "member.remove", target: m.userId } }),
  ]);
  for (const c of handling) publish(businessId, { type: "conversation.updated", conversationId: c.id });
  res.status(204).end();
});

/**
 * Owner sets a new password for a staff member who forgot theirs. Only allowed when the
 * person belongs to no other business, so one workspace's owner can't take over an
 * account that has access elsewhere.
 */
membersRouter.post("/:userId/reset-password", owner, perUser("pw-reset", 3_600_000, 20), async (req, res) => {
  const { businessId, userId } = ctx(req);
  const { password } = parse(z.object({ password: passwordSchema }), req.body);
  const m = await loadMember(businessId, param(req, "userId"));
  if (m.userId === userId) throw badRequest("Use change password for your own account");
  const memberships = await prisma.membership.count({ where: { userId: m.userId } });
  if (memberships > 1) throw forbidden("This person belongs to another business too; they must change their password themselves");
  await prisma.user.update({
    where: { id: m.userId },
    data: { passwordHash: await hashPassword(password), tokenVersion: { increment: 1 } },
  });
  await prisma.auditLog.create({ data: { businessId, actorId: userId, action: "member.reset-password", target: m.userId } });
  res.status(204).end();
});
