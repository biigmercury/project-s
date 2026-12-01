// Email/password sign-in with a signed, httpOnly session cookie.
// The token carries the user's tokenVersion; bumping it signs the user out everywhere.
import bcrypt from "bcryptjs";
import { Router, type RequestHandler, type Response } from "express";
import jwt from "jsonwebtoken";
import { z } from "zod";
import { env } from "../config/env.js";
import { prisma } from "../db/prisma.js";
import type { Role } from "../generated/prisma/enums.js";
import { badRequest, forbidden, HttpError, param, parse } from "./http.js";
import { rateLimit } from "./rateLimit.js";

const COOKIE = "sb_session";
const SESSION_DAYS = 7;

export const passwordSchema = z
  .string()
  .min(8, "Password must be at least 8 characters")
  .max(200)
  .refine((p) => /[A-Za-z]/.test(p) && /\d/.test(p), "Password must contain letters and numbers");

export const hashPassword = (password: string) => bcrypt.hash(password, 12);

function setSession(res: Response, user: { id: string; tokenVersion: number }) {
  const token = jwt.sign({ sub: user.id, v: user.tokenVersion }, env().JWT_SECRET, { expiresIn: `${SESSION_DAYS}d` });
  res.cookie(COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: env().NODE_ENV === "production",
    maxAge: SESSION_DAYS * 86_400_000,
    path: "/",
  });
}

export const requireAuth: RequestHandler = async (req, _res, next) => {
  const token = req.cookies?.[COOKIE];
  if (!token) throw new HttpError(401, "Please sign in", "unauthenticated");
  let payload: { sub: string; v?: number };
  try {
    payload = jwt.verify(token, env().JWT_SECRET) as { sub: string; v?: number };
  } catch {
    throw new HttpError(401, "Your session has expired. Please sign in again.", "unauthenticated");
  }
  const user = await prisma.user.findUnique({ where: { id: payload.sub }, select: { tokenVersion: true } });
  if (!user || user.tokenVersion !== (payload.v ?? 0)) {
    throw new HttpError(401, "Your session has expired. Please sign in again.", "unauthenticated");
  }
  req.auth = { userId: payload.sub };
  next();
};

/** Requires a membership in :businessId; optionally a minimum role. */
export function requireMember(role?: Role): RequestHandler {
  return async (req, _res, next) => {
    const businessId = param(req, "businessId");
    const membership = await prisma.membership.findUnique({
      where: { businessId_userId: { businessId, userId: req.auth!.userId } },
    });
    // Same response for "not a member" and "no such business": don't reveal other tenants.
    if (!membership) throw new HttpError(404, "Business not found", "not_found");
    if (role === "OWNER" && membership.role !== "OWNER") throw forbidden("Only the business owner can do this");
    req.business = { userId: req.auth!.userId, businessId, role: membership.role };
    next();
  };
}

export const authRouter = Router();

// 10 attempts per email+IP per 15 minutes.
const loginLimit = rateLimit({
  windowMs: 15 * 60_000,
  max: 10,
  key: (req) => `login:${String(req.body?.email ?? "").toLowerCase()}|${req.ip}`,
  message: "Too many sign-in attempts. Try again in 15 minutes.",
});

authRouter.post("/login", loginLimit, async (req, res) => {
  const body = parse(z.object({ email: z.email(), password: z.string().min(1) }), req.body);
  const user = await prisma.user.findUnique({ where: { email: body.email.toLowerCase() } });
  if (!user || !(await bcrypt.compare(body.password, user.passwordHash))) {
    throw new HttpError(401, "Email or password is incorrect", "invalid_credentials");
  }
  setSession(res, user);
  res.json(await me(user.id));
});

authRouter.post("/logout", (_req, res) => {
  res.clearCookie(COOKIE, { path: "/" });
  res.status(204).end();
});

authRouter.get("/me", requireAuth, async (req, res) => {
  res.json(await me(req.auth!.userId));
});

authRouter.patch("/me", requireAuth, async (req, res) => {
  const { name } = parse(z.object({ name: z.string().trim().min(1).max(120) }), req.body);
  await prisma.user.update({ where: { id: req.auth!.userId }, data: { name } });
  res.json(await me(req.auth!.userId));
});

/** Change your own password. Signs out other sessions; this one gets a fresh cookie. */
authRouter.post(
  "/change-password",
  requireAuth,
  rateLimit({ windowMs: 15 * 60_000, max: 10, key: (req) => `pw:${req.auth!.userId}` }),
  async (req, res) => {
    const body = parse(z.object({ currentPassword: z.string().min(1), newPassword: passwordSchema }), req.body);
    const user = await prisma.user.findUniqueOrThrow({ where: { id: req.auth!.userId } });
    if (!(await bcrypt.compare(body.currentPassword, user.passwordHash))) {
      throw badRequest("Current password is incorrect");
    }
    const updated = await prisma.user.update({
      where: { id: user.id },
      data: { passwordHash: await hashPassword(body.newPassword), tokenVersion: { increment: 1 } },
    });
    setSession(res, updated);
    res.status(204).end();
  },
);

export async function me(userId: string) {
  const user = await prisma.user.findUniqueOrThrow({
    where: { id: userId },
    include: { memberships: { include: { business: true }, orderBy: { createdAt: "asc" } } },
  });
  return {
    user: { id: user.id, name: user.name, email: user.email },
    businesses: user.memberships.map((m) => ({ id: m.business.id, name: m.business.name, slug: m.business.slug, role: m.role })),
  };
}
