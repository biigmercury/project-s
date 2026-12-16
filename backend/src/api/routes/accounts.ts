// Sign-up with an emailed code, password reset, Google sign-in and invite links.
import bcrypt from "bcryptjs";
import { Router } from "express";
import { z } from "zod";
import { env } from "../../config/env.js";
import { prisma } from "../../db/prisma.js";
import { sendMail } from "../../lib/mailer.js";
import { newCode, newToken, safeEqual, sha256 } from "../../lib/tokens.js";
import { logger } from "../../lib/logger.js";
import { hashPassword, me, passwordSchema, setSession } from "../auth.js";
import { badRequest, conflict, HttpError, notFound, parse } from "../http.js";
import { rateLimit } from "../rateLimit.js";
import { createBusinessWithOwner } from "./businesses.js";

export const accountsRouter = Router();
export const invitesRouter = Router();

const CODE_MINUTES = 15;
const MAX_CODE_ATTEMPTS = 5;
const RESET_HOURS = 1;
const normEmail = (e: string) => e.trim().toLowerCase();
const ipLimit = (name: string, windowMs: number, max: number) =>
  rateLimit({ windowMs, max, key: (req) => `${name}:${req.ip}`, message: "Too many attempts. Try again later." });

async function emailCode(email: string, code: string) {
  await sendMail({
    to: email,
    subject: "Your Skillboost confirmation code",
    text: `Your Skillboost confirmation code is ${code}.\n\nIt expires in ${CODE_MINUTES} minutes. If you didn't try to create an account, ignore this email.\n`,
  });
}

// ---------------------------------------------------------------- sign-up

accountsRouter.post("/signup", ipLimit("signup", 3_600_000, 20), async (req, res) => {
  const body = parse(
    z.object({
      name: z.string().trim().min(1).max(120),
      businessName: z.string().trim().min(2).max(80),
      email: z.email(),
      password: passwordSchema,
    }),
    req.body,
  );
  const email = normEmail(body.email);
  if (await prisma.user.findUnique({ where: { email } })) throw new HttpError(409, "email: An account with this email already exists", "conflict");
  if (env().EMAIL_VERIFICATION === "off") {
    // No email is set up yet: create the account now and sign in, with no code step.
    const user = await prisma.user.create({ data: { email, name: body.name, passwordHash: await hashPassword(body.password) } });
    const business = await createBusinessWithOwner(user.id, body.businessName);
    await prisma.auditLog.create({ data: { businessId: business.id, actorId: user.id, action: "business.create" } });
    setSession(res, user);
    return void res.json(await me(user.id));
  }
  const { code, hash } = newCode();
  const data = {
    name: body.name,
    businessName: body.businessName,
    passwordHash: await hashPassword(body.password),
    codeHash: hash,
    attempts: 0,
    expiresAt: new Date(Date.now() + CODE_MINUTES * 60_000),
    lastSentAt: new Date(),
  };
  await prisma.pendingSignup.upsert({ where: { email }, create: { email, ...data }, update: data });
  await emailCode(email, code);
  res.status(204).end();
});

accountsRouter.post("/verify-email", ipLimit("verify", 15 * 60_000, 30), async (req, res) => {
  const { email: rawEmail, code } = parse(z.object({ email: z.email(), code: z.string().trim().regex(/^\d{6}$/, "Enter the 6-digit code") }), req.body);
  const email = normEmail(rawEmail);
  const pending = await prisma.pendingSignup.findUnique({ where: { email } });
  const wrong = new HttpError(400, "code: That code is wrong or has expired", "validation_error");
  if (!pending || pending.expiresAt < new Date() || pending.attempts >= MAX_CODE_ATTEMPTS) throw wrong;
  if (!safeEqual(pending.codeHash, sha256(code))) {
    await prisma.pendingSignup.update({ where: { email }, data: { attempts: { increment: 1 } } });
    throw wrong;
  }
  if (await prisma.user.findUnique({ where: { email } })) throw new HttpError(409, "email: An account with this email already exists", "conflict");

  const user = await prisma.user.create({ data: { email, name: pending.name, passwordHash: pending.passwordHash } });
  const business = await createBusinessWithOwner(user.id, pending.businessName);
  await prisma.pendingSignup.delete({ where: { email } });
  await prisma.auditLog.create({ data: { businessId: business.id, actorId: user.id, action: "business.create" } });
  setSession(res, user);
  res.json(await me(user.id));
});

accountsRouter.post("/resend-code", ipLimit("resend", 3_600_000, 20), async (req, res) => {
  const { email: rawEmail } = parse(z.object({ email: z.email() }), req.body);
  const email = normEmail(rawEmail);
  const pending = await prisma.pendingSignup.findUnique({ where: { email } });
  if (!pending) return void res.status(204).end(); // don't reveal whether a sign-up exists
  const wait = 60_000 - (Date.now() - pending.lastSentAt.getTime());
  if (wait > 0) {
    res.setHeader("Retry-After", String(Math.ceil(wait / 1000)));
    throw new HttpError(429, "Wait a minute before asking for another code", "rate_limited");
  }
  const { code, hash } = newCode();
  await prisma.pendingSignup.update({
    where: { email },
    data: { codeHash: hash, attempts: 0, expiresAt: new Date(Date.now() + CODE_MINUTES * 60_000), lastSentAt: new Date() },
  });
  await emailCode(email, code);
  res.status(204).end();
});

// ---------------------------------------------------------------- forgot / reset password

accountsRouter.post("/forgot-password", ipLimit("forgot", 3_600_000, 20), async (req, res) => {
  const { email: rawEmail } = parse(z.object({ email: z.email() }), req.body);
  const user = await prisma.user.findUnique({ where: { email: normEmail(rawEmail) } });
  if (user) {
    const { token, hash } = newToken();
    await prisma.passwordReset.create({ data: { userId: user.id, tokenHash: hash, expiresAt: new Date(Date.now() + RESET_HOURS * 3_600_000) } });
    // A failure to send must not reveal that the account exists.
    await sendMail({
      to: user.email,
      subject: "Reset your Skillboost password",
      text: `Open this link to choose a new password (valid for ${RESET_HOURS} hour):\n${env().FRONTEND_URL}/reset-password?token=${token}\n\nIf you didn't ask for this, ignore this email.\n`,
    }).catch((err) => logger.error({ err: String(err) }, "reset email failed"));
  }
  res.status(204).end();
});

accountsRouter.post("/reset-password", ipLimit("reset", 3_600_000, 30), async (req, res) => {
  const { token, password } = parse(z.object({ token: z.string().min(10), password: passwordSchema }), req.body);
  const reset = await prisma.passwordReset.findUnique({ where: { tokenHash: sha256(token) } });
  if (!reset || reset.expiresAt < new Date()) throw badRequest("token: This reset link has expired. Ask for a new one.");
  await prisma.$transaction([
    // Ends every session for that user.
    prisma.user.update({ where: { id: reset.userId }, data: { passwordHash: await hashPassword(password), tokenVersion: { increment: 1 } } }),
    prisma.passwordReset.deleteMany({ where: { userId: reset.userId } }),
  ]);
  res.status(204).end();
});

// ---------------------------------------------------------------- Google sign-in

const STATE_COOKIE = "sb_oauth";

/** Only paths on this site, never another host. */
export function safeReturnTo(value: unknown): string {
  const v = typeof value === "string" ? value : "";
  return v.startsWith("/") && !v.startsWith("//") && !v.includes("\\") ? v : "/";
}

function googleConfig() {
  const { GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_REDIRECT_URI } = env();
  if (!GOOGLE_CLIENT_ID || !GOOGLE_CLIENT_SECRET || !GOOGLE_REDIRECT_URI) return null;
  return { id: GOOGLE_CLIENT_ID, secret: GOOGLE_CLIENT_SECRET, redirect: GOOGLE_REDIRECT_URI };
}

const fail = (res: import("express").Response) => res.redirect(`${env().FRONTEND_URL}/sign-in?error=google`);

accountsRouter.get("/google", (req, res) => {
  const cfg = googleConfig();
  if (!cfg) return void fail(res);
  const { token } = newToken();
  const state = `${token}.${Buffer.from(safeReturnTo(req.query.returnTo)).toString("base64url")}`;
  res.cookie(STATE_COOKIE, sha256(state), { httpOnly: true, sameSite: "lax", secure: env().NODE_ENV === "production", maxAge: 10 * 60_000, path: "/" });
  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.search = new URLSearchParams({
    client_id: cfg.id,
    redirect_uri: cfg.redirect,
    response_type: "code",
    scope: "openid email profile",
    state,
    prompt: "select_account",
  }).toString();
  res.redirect(url.toString());
});

accountsRouter.get("/google/callback", async (req, res) => {
  const cfg = googleConfig();
  const state = String(req.query.state ?? "");
  const code = String(req.query.code ?? "");
  const expected = req.cookies?.[STATE_COOKIE];
  res.clearCookie(STATE_COOKIE, { path: "/" });
  if (!cfg || !code || !expected || !safeEqual(String(expected), sha256(state))) return void fail(res);

  try {
    const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ code, client_id: cfg.id, client_secret: cfg.secret, redirect_uri: cfg.redirect, grant_type: "authorization_code" }),
    });
    if (!tokenRes.ok) return void fail(res);
    // The id token comes straight from Google over TLS, so its claims can be read as they are.
    const { id_token } = (await tokenRes.json()) as { id_token?: string };
    const claims = JSON.parse(Buffer.from(String(id_token).split(".")[1], "base64url").toString()) as {
      sub?: string; email?: string; email_verified?: boolean; name?: string; aud?: string;
    };
    if (!claims.sub || !claims.email || !claims.email_verified || claims.aud !== cfg.id) return void fail(res);

    const email = normEmail(claims.email);
    let user = (await prisma.user.findUnique({ where: { googleId: claims.sub } })) ?? (await prisma.user.findUnique({ where: { email } }));
    if (user && user.googleId !== claims.sub) user = await prisma.user.update({ where: { id: user.id }, data: { googleId: claims.sub } });
    if (!user) {
      const name = claims.name?.trim() || email.split("@")[0];
      user = await prisma.user.create({ data: { email, name, googleId: claims.sub } });
      await createBusinessWithOwner(user.id, `${name.split(" ")[0]}'s business`.slice(0, 80));
    }
    setSession(res, user);
    const returnTo = safeReturnTo(Buffer.from(state.split(".")[1] ?? "", "base64url").toString());
    res.redirect(`${env().FRONTEND_URL}${returnTo}`);
  } catch (err) {
    logger.warn({ err: String(err) }, "google sign-in failed");
    fail(res);
  }
});

// ---------------------------------------------------------------- invite links

async function findInvite(token: string) {
  const invite = await prisma.invite.findUnique({
    where: { tokenHash: sha256(token) },
    include: { business: { select: { name: true } }, customRole: { select: { name: true } } },
  });
  if (!invite || invite.expiresAt < new Date()) throw notFound("This invite is no longer valid");
  return invite;
}

invitesRouter.get("/:token", ipLimit("invite", 15 * 60_000, 60), async (req, res) => {
  const invite = await findInvite(String(req.params.token));
  const [user, inviter] = await Promise.all([
    prisma.user.findUnique({ where: { email: invite.email }, select: { id: true } }),
    invite.invitedById ? prisma.user.findUnique({ where: { id: invite.invitedById }, select: { name: true } }) : null,
  ]);
  res.json({
    email: invite.email,
    businessName: invite.business.name,
    roleName: invite.role === "CUSTOM" ? (invite.customRole?.name ?? "Custom") : ({ OWNER: "Owner", MANAGER: "Manager", STAFF: "Staff" } as const)[invite.role],
    invitedBy: inviter?.name ?? "A teammate",
    hasAccount: !!user,
  });
});

invitesRouter.post("/:token/accept", ipLimit("invite-accept", 15 * 60_000, 30), async (req, res) => {
  const invite = await findInvite(String(req.params.token));
  const body = parse(z.object({ name: z.string().trim().min(1).max(120).optional(), password: passwordSchema.optional() }), req.body ?? {});
  let user = await prisma.user.findUnique({ where: { email: invite.email } });
  if (!user) {
    if (!body.name) throw badRequest("name: Enter your name");
    if (!body.password) throw badRequest("password: Choose a password");
    user = await prisma.user.create({ data: { email: invite.email, name: body.name, passwordHash: await hashPassword(body.password) } });
  }
  if (await prisma.membership.findUnique({ where: { businessId_userId: { businessId: invite.businessId, userId: user.id } } })) {
    throw conflict("You are already a member of this business");
  }
  await prisma.$transaction([
    prisma.membership.create({ data: { businessId: invite.businessId, userId: user.id, role: invite.role, customRoleId: invite.customRoleId } }),
    prisma.invite.delete({ where: { id: invite.id } }),
    prisma.auditLog.create({ data: { businessId: invite.businessId, actorId: user.id, action: "member.join" } }),
  ]);
  setSession(res, user);
  res.json(await me(user.id));
});
