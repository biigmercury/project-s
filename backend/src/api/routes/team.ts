// Team: members, email invites and roles (members:manage).
import { Router } from "express";
import { z } from "zod";
import { env } from "../../config/env.js";
import { prisma } from "../../db/prisma.js";
import type { Role } from "../../generated/prisma/enums.js";
import { sendMail } from "../../lib/mailer.js";
import { newToken } from "../../lib/tokens.js";
import { publish } from "../../realtime/events.js";
import { requirePermission } from "../auth.js";
import { badRequest, conflict, ctx, notFound, param, parse } from "../http.js";
import { BUILT_IN_NAMES, BUILT_IN_PERMISSIONS, isPermission, OWNER_ONLY, permissionsFor, type BuiltInRole } from "../permissions.js";
import { perUser } from "../rateLimit.js";

export const membersRouter = Router({ mergeParams: true });
export const rolesRouter = Router({ mergeParams: true });

const manage = requirePermission("members:manage");
const INVITE_DAYS = 7;
const BUILT_IN_IDS = Object.keys(BUILT_IN_PERMISSIONS) as BuiltInRole[];

interface Resolved {
  role: Role;
  customRoleId: string | null;
  roleName: string;
}

/** A roleId is OWNER, MANAGER or STAFF, or the id of one of this business's custom roles. */
async function resolveRole(businessId: string, roleId: string): Promise<Resolved> {
  if ((BUILT_IN_IDS as string[]).includes(roleId)) {
    const role = roleId as BuiltInRole;
    return { role, customRoleId: null, roleName: BUILT_IN_NAMES[role] };
  }
  const custom = await prisma.customRole.findFirst({ where: { id: roleId, businessId } });
  if (!custom) throw badRequest("roleId: that role does not exist");
  return { role: "CUSTOM", customRoleId: custom.id, roleName: custom.name };
}

const roleName = (role: Role, custom?: { name: string } | null) => (role === "CUSTOM" ? (custom?.name ?? "Custom") : BUILT_IN_NAMES[role]);

type MemberRow = {
  role: Role;
  createdAt: Date;
  customRoleId: string | null;
  customRole: { name: string } | null;
  user: { id: string; name: string; email: string };
};

const serializeMember = (m: MemberRow) => ({
  ...m.user,
  role: m.role,
  roleId: m.role === "CUSTOM" ? m.customRoleId : m.role,
  roleName: roleName(m.role, m.customRole),
  status: "ACTIVE" as const,
  joinedAt: m.createdAt,
});

type InviteRow = { id: string; email: string; role: Role; customRoleId: string | null; customRole: { name: string } | null; createdAt: Date };

const serializeInvite = (i: InviteRow) => ({
  id: i.id,
  name: "",
  email: i.email,
  role: i.role,
  roleId: i.role === "CUSTOM" ? i.customRoleId : i.role,
  roleName: roleName(i.role, i.customRole),
  status: "INVITED" as const,
  joinedAt: i.createdAt,
});

membersRouter.get("/", async (req, res) => {
  const { businessId, permissions } = ctx(req);
  const canSeeInvites = permissions.includes("members:manage");
  const [members, invites] = await Promise.all([
    prisma.membership.findMany({
      where: { businessId },
      include: { user: { select: { id: true, name: true, email: true } }, customRole: { select: { name: true } } },
      orderBy: { createdAt: "asc" },
    }),
    canSeeInvites
      ? prisma.invite.findMany({
          where: { businessId, expiresAt: { gt: new Date() } },
          include: { customRole: { select: { name: true } } },
          orderBy: { createdAt: "asc" },
        })
      : Promise.resolve([]),
  ]);
  res.json({ items: [...members.map(serializeMember), ...invites.map(serializeInvite)] });
});

export async function sendInviteEmail(businessName: string, inviter: string, email: string, token: string) {
  await sendMail({
    to: email,
    subject: `${inviter} invited you to ${businessName} on Skillboost`,
    text: `${inviter} invited you to join ${businessName} on Skillboost.\n\nOpen this link to accept (valid for ${INVITE_DAYS} days):\n${env().FRONTEND_URL}/invite/${token}\n`,
  });
}

membersRouter.post("/invite", manage, perUser("invite", 3_600_000, 30), async (req, res) => {
  const { businessId, userId } = ctx(req);
  const body = parse(z.object({ email: z.email(), roleId: z.string().min(1) }), req.body);
  const email = body.email.toLowerCase();
  const resolved = await resolveRole(businessId, body.roleId);

  const existingUser = await prisma.user.findUnique({ where: { email } });
  if (existingUser && (await prisma.membership.findUnique({ where: { businessId_userId: { businessId, userId: existingUser.id } } }))) {
    throw conflict("This person is already a member");
  }
  const { token, hash } = newToken();
  const data = {
    role: resolved.role,
    customRoleId: resolved.customRoleId,
    tokenHash: hash,
    invitedById: userId,
    expiresAt: new Date(Date.now() + INVITE_DAYS * 86_400_000),
  };
  // One pending invite per email: inviting again replaces it.
  const invite = await prisma.invite.upsert({
    where: { businessId_email: { businessId, email } },
    create: { businessId, email, ...data },
    update: data,
    include: { customRole: { select: { name: true } } },
  });
  const [business, inviter] = await Promise.all([
    prisma.business.findUniqueOrThrow({ where: { id: businessId }, select: { name: true } }),
    prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { name: true } }),
  ]);
  await sendInviteEmail(business.name, inviter.name, email, token);
  await prisma.auditLog.create({ data: { businessId, actorId: userId, action: "member.invite", target: `${email}:${resolved.roleName}` } });
  publish(businessId, { type: "members.updated" });
  res.status(201).json(serializeInvite(invite));
});

/** :userId is a member's user id, or the id of a pending invite. */
async function findInvite(businessId: string, id: string) {
  return prisma.invite.findFirst({ where: { businessId, id }, include: { customRole: { select: { name: true } } } });
}

membersRouter.post("/:userId/resend-invite", manage, perUser("invite", 3_600_000, 30), async (req, res) => {
  const { businessId, userId } = ctx(req);
  const invite = await findInvite(businessId, param(req, "userId"));
  if (!invite) throw notFound("Invite not found");
  const { token, hash } = newToken();
  await prisma.invite.update({ where: { id: invite.id }, data: { tokenHash: hash, expiresAt: new Date(Date.now() + INVITE_DAYS * 86_400_000) } });
  const [business, inviter] = await Promise.all([
    prisma.business.findUniqueOrThrow({ where: { id: businessId }, select: { name: true } }),
    prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { name: true } }),
  ]);
  await sendInviteEmail(business.name, inviter.name, invite.email, token);
  res.status(204).end();
});

const ownerCount = (businessId: string) => prisma.membership.count({ where: { businessId, role: "OWNER" } });

async function loadMember(businessId: string, memberId: string) {
  const m = await prisma.membership.findUnique({
    where: { businessId_userId: { businessId, userId: memberId } },
    include: { user: { select: { id: true, name: true, email: true } }, customRole: { select: { name: true } } },
  });
  if (!m) throw notFound("Member not found");
  return m;
}

membersRouter.patch("/:userId", manage, async (req, res) => {
  const { businessId, userId } = ctx(req);
  const { roleId } = parse(z.object({ roleId: z.string().min(1) }), req.body);
  const resolved = await resolveRole(businessId, roleId);
  const id = param(req, "userId");

  const invite = await findInvite(businessId, id);
  if (invite) {
    const updated = await prisma.invite.update({
      where: { id: invite.id },
      data: { role: resolved.role, customRoleId: resolved.customRoleId },
      include: { customRole: { select: { name: true } } },
    });
    return void res.json(serializeInvite(updated));
  }

  const m = await loadMember(businessId, id);
  if (m.role === "OWNER" && resolved.role !== "OWNER" && (await ownerCount(businessId)) === 1) {
    throw conflict("A business needs at least one owner");
  }
  const updated = await prisma.membership.update({
    where: { id: m.id },
    data: { role: resolved.role, customRoleId: resolved.customRoleId },
    include: { user: { select: { id: true, name: true, email: true } }, customRole: { select: { name: true } } },
  });
  await prisma.auditLog.create({ data: { businessId, actorId: userId, action: "member.role", target: `${m.userId}:${resolved.roleName}` } });
  publish(businessId, { type: "members.updated" });
  res.json(serializeMember(updated));
});

/** Remove a member or cancel an invite. Chats they were handling go back to "needs a person". */
membersRouter.delete("/:userId", manage, async (req, res) => {
  const { businessId, userId } = ctx(req);
  const id = param(req, "userId");
  const invite = await findInvite(businessId, id);
  if (invite) {
    await prisma.invite.delete({ where: { id: invite.id } });
    publish(businessId, { type: "members.updated" });
    return void res.status(204).end();
  }

  const m = await loadMember(businessId, id);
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
    // Sign them out of this business on every device.
    prisma.user.update({ where: { id: m.userId }, data: { tokenVersion: { increment: 1 } } }),
    prisma.auditLog.create({ data: { businessId, actorId: userId, action: "member.remove", target: m.userId } }),
  ]);
  for (const c of handling) publish(businessId, { type: "conversation.updated", conversationId: c.id });
  publish(businessId, { type: "members.updated" });
  res.status(204).end();
});

// ---------------------------------------------------------------- roles

const permissionList = z
  .array(z.string())
  .max(50)
  .transform((list, ctx) => {
    for (const p of list) {
      if (!isPermission(p)) ctx.addIssue({ code: "custom", message: `Unknown permission "${p}"` });
      else if (OWNER_ONLY.includes(p)) ctx.addIssue({ code: "custom", message: `"${p}" can only be held by the owner` });
    }
    return [...new Set(list)];
  });

const roleBody = z.object({ name: z.string().trim().min(2).max(40), permissions: permissionList });

async function serializeRoles(businessId: string) {
  const [custom, memberships, invites] = await Promise.all([
    prisma.customRole.findMany({ where: { businessId }, orderBy: { createdAt: "asc" } }),
    prisma.membership.groupBy({ by: ["role", "customRoleId"], where: { businessId }, _count: { _all: true } }),
    prisma.invite.groupBy({ by: ["role", "customRoleId"], where: { businessId }, _count: { _all: true } }),
  ]);
  const count = (role: Role, customRoleId: string | null) =>
    [...memberships, ...invites]
      .filter((g) => g.role === role && (role !== "CUSTOM" || g.customRoleId === customRoleId))
      .reduce((n, g) => n + g._count._all, 0);
  return [
    ...BUILT_IN_IDS.map((r) => ({
      id: r,
      name: BUILT_IN_NAMES[r],
      role: r as Role,
      builtIn: true,
      permissions: permissionsFor(r),
      memberCount: count(r, null),
    })),
    ...custom.map((c) => ({
      id: c.id,
      name: c.name,
      role: "CUSTOM" as Role,
      builtIn: false,
      permissions: permissionsFor("CUSTOM", c),
      memberCount: count("CUSTOM", c.id),
    })),
  ];
}

rolesRouter.get("/", manage, async (req, res) => {
  res.json({ items: await serializeRoles(ctx(req).businessId) });
});

rolesRouter.post("/", manage, async (req, res) => {
  const { businessId, userId } = ctx(req);
  const body = parse(roleBody, req.body);
  if (BUILT_IN_IDS.some((r) => BUILT_IN_NAMES[r].toLowerCase() === body.name.toLowerCase())) throw conflict("That name is used by a built-in role");
  if (await prisma.customRole.findUnique({ where: { businessId_name: { businessId, name: body.name } } })) throw conflict("A role with this name already exists");
  const created = await prisma.customRole.create({ data: { businessId, name: body.name, permissions: body.permissions } });
  await prisma.auditLog.create({ data: { businessId, actorId: userId, action: "role.create", target: created.id } });
  res.status(201).json((await serializeRoles(businessId)).find((r) => r.id === created.id));
});

rolesRouter.patch("/:id", manage, async (req, res) => {
  const { businessId, userId } = ctx(req);
  const id = param(req, "id");
  if ((BUILT_IN_IDS as string[]).includes(id)) throw conflict("Built-in roles can't be changed");
  const existing = await prisma.customRole.findFirst({ where: { id, businessId } });
  if (!existing) throw notFound("Role not found");
  const body = parse(roleBody.partial(), req.body);
  if (body.name && body.name.toLowerCase() !== existing.name.toLowerCase()) {
    if (BUILT_IN_IDS.some((r) => BUILT_IN_NAMES[r].toLowerCase() === body.name!.toLowerCase())) throw conflict("That name is used by a built-in role");
    if (await prisma.customRole.findUnique({ where: { businessId_name: { businessId, name: body.name } } })) throw conflict("A role with this name already exists");
  }
  await prisma.customRole.update({ where: { id }, data: { ...(body.name ? { name: body.name } : {}), ...(body.permissions ? { permissions: body.permissions } : {}) } });
  await prisma.auditLog.create({ data: { businessId, actorId: userId, action: "role.update", target: id } });
  publish(businessId, { type: "members.updated" });
  res.json((await serializeRoles(businessId)).find((r) => r.id === id));
});

rolesRouter.delete("/:id", manage, async (req, res) => {
  const { businessId, userId } = ctx(req);
  const id = param(req, "id");
  if ((BUILT_IN_IDS as string[]).includes(id)) throw conflict("Built-in roles can't be deleted");
  const existing = await prisma.customRole.findFirst({ where: { id, businessId } });
  if (!existing) throw notFound("Role not found");
  const inUse = (await prisma.membership.count({ where: { customRoleId: id } })) + (await prisma.invite.count({ where: { customRoleId: id } }));
  if (inUse > 0) throw conflict("Change the role of the people who have it first");
  await prisma.customRole.delete({ where: { id } });
  await prisma.auditLog.create({ data: { businessId, actorId: userId, action: "role.delete", target: id } });
  res.status(204).end();
});
