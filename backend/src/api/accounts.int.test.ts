import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import { env } from "../config/env.js";
import { prisma } from "../db/prisma.js";
import { addMember, createBusiness, createUser, resetDb } from "../../test/db.js";
import { mails } from "../../test/fakes.js";
import { createApp } from "./app.js";

const app = createApp();
beforeEach(resetDb);

async function signIn(email: string, password = "password123") {
  const agent = request.agent(app);
  await agent.post("/auth/login").send({ email, password }).expect(200);
  return agent;
}

const lastMail = () => mails[mails.length - 1];
const codeFrom = (text: string) => /\b(\d{6})\b/.exec(text)![1];
const tokenFrom = (text: string, marker: string) => new RegExp(`${marker}([\\w-]+)`).exec(text)![1];

/** A business with an owner, a manager, a staff member and one chat. */
async function team() {
  const business = await createBusiness("Skillboost");
  const [owner, manager, staff, staff2] = await Promise.all(["Owner", "Manager", "Staff", "Staff Two"].map((n) => createUser(n)));
  await addMember(business.id, owner.id, "OWNER");
  await addMember(business.id, manager.id, "MANAGER");
  await addMember(business.id, staff.id, "STAFF");
  await addMember(business.id, staff2.id, "STAFF");
  const lead = await prisma.lead.create({
    data: {
      businessId: business.id,
      whatsappId: "c1@s.whatsapp.net",
      phone: "+2348030000101",
      profileName: "Ifeoma",
      conversation: { create: { businessId: business.id, mode: "NEEDS_PERSON", handoffReason: 'Asked about "payment"' } },
    },
    include: { conversation: true },
  });
  return {
    business,
    base: `/businesses/${business.id}`,
    conversationId: lead.conversation!.id,
    leadId: lead.id,
    users: { owner, manager, staff, staff2 },
    owner: await signIn(owner.email),
    manager: await signIn(manager.email),
    staff: await signIn(staff.email),
    staff2: await signIn(staff2.email),
  };
}

describe("sign-up with an emailed code", () => {
  const body = { name: "Ada Obi", businessName: "Ada Academy", email: "Ada@Test.local", password: "secret1234" };

  it("creates the account and business after the code is confirmed", async () => {
    await request(app).post("/auth/signup").send(body).expect(204);
    expect(lastMail().to).toBe("ada@test.local");
    expect(await prisma.user.count()).toBe(0);

    await request(app).post("/auth/verify-email").send({ email: "ada@test.local", code: "000000" }).expect(400);
    const agent = request.agent(app);
    const res = await agent.post("/auth/verify-email").send({ email: "ada@test.local", code: codeFrom(lastMail().text) }).expect(200);
    expect(res.body.user).toMatchObject({ email: "ada@test.local", name: "Ada Obi", tourCompletedAt: null });
    expect(res.body.businesses[0]).toMatchObject({ name: "Ada Academy", role: "OWNER" });
    await agent.get("/auth/me").expect(200);
  });

  it("rejects an email that already has an account, and a code used too often", async () => {
    await createUser("Existing").then((u) => prisma.user.update({ where: { id: u.id }, data: { email: "taken@test.local" } }));
    const res = await request(app).post("/auth/signup").send({ ...body, email: "taken@test.local" }).expect(409);
    expect(res.body.error.message).toMatch(/^email:/);

    await request(app).post("/auth/signup").send(body).expect(204);
    for (let i = 0; i < 5; i++) await request(app).post("/auth/verify-email").send({ email: "ada@test.local", code: "111111" }).expect(400);
    await request(app).post("/auth/verify-email").send({ email: "ada@test.local", code: codeFrom(lastMail().text) }).expect(400);
  });

  it("signs in at once with no email when EMAIL_VERIFICATION is off", async () => {
    env().EMAIL_VERIFICATION = "off";
    try {
      const agent = request.agent(app);
      const res = await agent.post("/auth/signup").send(body).expect(200);
      expect(res.body.user).toMatchObject({ email: "ada@test.local", name: "Ada Obi" });
      expect(res.body.businesses[0]).toMatchObject({ name: "Ada Academy", role: "OWNER" });
      expect(mails).toHaveLength(0);
      expect(await prisma.pendingSignup.count()).toBe(0);
      await agent.get("/auth/me").expect(200);
      await request(app).post("/auth/signup").send(body).expect(409);
    } finally {
      env().EMAIL_VERIFICATION = "on";
    }
  });

  it("asks for an emailed code on every sign-in when LOGIN_CODE is on", async () => {
    const user = await createUser("Ada");
    env().LOGIN_CODE = "on";
    try {
      const agent = request.agent(app);
      await agent.post("/auth/login").send({ email: user.email, password: "password123" }).expect(204);
      await agent.get("/auth/me").expect(401); // the password alone doesn't sign in
      await agent.post("/auth/login/verify").send({ email: user.email, code: "000000" }).expect(400);
      await agent.post("/auth/login/verify").send({ email: user.email, code: codeFrom(lastMail().text) }).expect(200);
      await agent.get("/auth/me").expect(200);
      await request(app).post("/auth/login").send({ email: user.email, password: "wrong-pass1" }).expect(401);
    } finally {
      env().LOGIN_CODE = "off";
    }
  });

  it("allows one new code a minute", async () => {
    await request(app).post("/auth/signup").send(body).expect(204);
    await request(app).post("/auth/resend-code").send({ email: "ada@test.local" }).expect(429);
    await prisma.pendingSignup.update({ where: { email: "ada@test.local" }, data: { lastSentAt: new Date(Date.now() - 61_000) } });
    await request(app).post("/auth/resend-code").send({ email: "ada@test.local" }).expect(204);
    expect(mails).toHaveLength(2);
  });
});

describe("forgot and reset password", () => {
  it("emails a link, resets the password and ends other sessions", async () => {
    const u = await createUser("Reset Me");
    const old = await signIn(u.email);
    await request(app).post("/auth/forgot-password").send({ email: "nobody@test.local" }).expect(204);
    expect(mails).toHaveLength(0); // no hint that the email is unknown
    await request(app).post("/auth/forgot-password").send({ email: u.email }).expect(204);
    const token = tokenFrom(lastMail().text, "token=");

    await request(app).post("/auth/reset-password").send({ token: "wrong-token-value", password: "newpass1234" }).expect(400);
    await request(app).post("/auth/reset-password").send({ token, password: "newpass1234" }).expect(204);
    await old.get("/auth/me").expect(401);
    await signIn(u.email, "newpass1234");
    await request(app).post("/auth/reset-password").send({ token, password: "another1234" }).expect(400); // single use
  });
});

describe("roles and permissions", () => {
  it("enforces the permission table on routes", async () => {
    const t = await team();
    await t.staff.get(`${t.base}/stats?period=7d`).expect(403);
    await t.manager.get(`${t.base}/stats?period=7d`).expect(200);
    await t.staff.get(`${t.base}/settings`).expect(403);
    await t.manager.get(`${t.base}/settings`).expect(200);
    await t.manager.patch(`${t.base}/settings`).send({ autoReplyEnabled: false }).expect(403);
    await t.owner.patch(`${t.base}/settings`).send({ autoReplyEnabled: false }).expect(200);
    await t.staff.get(`${t.base}/replies`).expect(200);
    await t.staff.post(`${t.base}/replies`).send({ title: "T", body: "B", menuLabel: "L", keywords: ["zzz"] }).expect(403);
    await t.manager.delete(`${t.base}/leads/${t.leadId}`).expect(403);
    await t.manager.get(`${t.base}/members`).expect(200);
    await t.manager.post(`${t.base}/members/invite`).send({ email: "a@test.local", roleId: "STAFF" }).expect(403);
    await t.manager.post(`${t.base}/whatsapp/connect`).expect(403);
  });

  it("lets staff and managers change only the limits they use", async () => {
    const t = await team();
    await t.staff.patch(`${t.base}/settings/limits`).send({ followUpDailyCap: 40 }).expect(200);
    await t.staff.patch(`${t.base}/settings/limits`).send({ broadcastHourlyCap: 500 }).expect(403);
    await t.manager.patch(`${t.base}/settings/limits`).send({ broadcastHourlyCap: 500, broadcastDailyCap: 2000 }).expect(200);
    const s = await prisma.businessSettings.findUniqueOrThrow({ where: { businessId: t.business.id } });
    expect(s).toMatchObject({ followUpDailyCap: 40, broadcastHourlyCap: 500, broadcastDailyCap: 2000 });
  });

  it("builds custom roles and applies them", async () => {
    const t = await team();
    const roles = await t.owner.get(`${t.base}/roles`).expect(200);
    expect(roles.body.items.map((r: { id: string }) => r.id)).toEqual(["OWNER", "MANAGER", "STAFF"]);
    expect(roles.body.items.find((r: { id: string }) => r.id === "STAFF").memberCount).toBe(2);

    await t.owner.post(`${t.base}/roles`).send({ name: "HR", permissions: ["members:manage"] }).expect(400);
    await t.owner.post(`${t.base}/roles`).send({ name: "HR", permissions: ["nonsense"] }).expect(400);
    await t.owner.post(`${t.base}/roles`).send({ name: "Manager", permissions: [] }).expect(409);
    const hr = await t.owner.post(`${t.base}/roles`).send({ name: "HR", permissions: ["insights:view", "contacts:import"] }).expect(201);
    expect(hr.body).toMatchObject({ name: "HR", builtIn: false, memberCount: 0 });

    await t.owner.patch(`${t.base}/members/${t.users.staff.id}`).send({ roleId: hr.body.id }).expect(200);
    const me = await t.staff.get("/auth/me").expect(200);
    expect(me.body.businesses[0]).toMatchObject({ role: "CUSTOM", roleId: hr.body.id, roleName: "HR", permissions: ["insights:view", "contacts:import"] });
    await t.staff.get(`${t.base}/stats?period=7d`).expect(200);
    await t.staff.post(`${t.base}/conversations/${t.conversationId}/take-over`).expect(403);

    await t.owner.delete(`${t.base}/roles/${hr.body.id}`).expect(409); // still in use
    await t.owner.patch(`${t.base}/roles/STAFF`).send({ name: "X" }).expect(409);
    await t.owner.patch(`${t.base}/members/${t.users.staff.id}`).send({ roleId: "STAFF" }).expect(200);
    await t.owner.delete(`${t.base}/roles/${hr.body.id}`).expect(204);
  });
});

describe("invites", () => {
  it("lets a new person accept and sign in, and an existing account join", async () => {
    const t = await team();
    await t.owner.post(`${t.base}/members/invite`).send({ email: "new@test.local", roleId: "MANAGER" }).expect(201);
    const token = tokenFrom(lastMail().text, "/invite/");

    const info = await request(app).get(`/invites/${token}`).expect(200);
    expect(info.body).toMatchObject({ email: "new@test.local", businessName: "Skillboost", roleName: "Manager", hasAccount: false });
    await request(app).post(`/invites/${token}/accept`).send({}).expect(400); // new accounts need a name and password

    const agent = request.agent(app);
    const joined = await agent.post(`/invites/${token}/accept`).send({ name: "Nia", password: "welcome123" }).expect(200);
    expect(joined.body.user.tourCompletedAt).toBeNull();
    expect(joined.body.businesses[0]).toMatchObject({ role: "MANAGER" });
    await request(app).get(`/invites/${token}`).expect(404); // single use

    const members = await t.owner.get(`${t.base}/members`).expect(200);
    expect(members.body.items.filter((m: { status: string }) => m.status === "INVITED")).toHaveLength(0);

    // An existing account is added without a password.
    const other = await createBusiness("Other");
    const ownerOfOther = await createUser("Other Owner");
    await addMember(other.id, ownerOfOther.id, "OWNER");
    const ownerAgent = await signIn(ownerOfOther.email);
    await ownerAgent.post(`/businesses/${other.id}/members/invite`).send({ email: t.users.staff.email, roleId: "STAFF" }).expect(201);
    const t2 = tokenFrom(lastMail().text, "/invite/");
    expect((await request(app).get(`/invites/${t2}`)).body.hasAccount).toBe(true);
    const res = await request(app).post(`/invites/${t2}/accept`).send({}).expect(200);
    expect(res.body.businesses).toHaveLength(2);
  });

  it("shows pending invites to the owner only, and lets the owner cancel or resend", async () => {
    const t = await team();
    const inv = await t.owner.post(`${t.base}/members/invite`).send({ email: "p@test.local", roleId: "STAFF" }).expect(201);
    const first = tokenFrom(lastMail().text, "/invite/");
    expect((await t.staff.get(`${t.base}/members`)).body.items.some((m: { status: string }) => m.status === "INVITED")).toBe(false);
    expect((await t.owner.get(`${t.base}/members`)).body.items.some((m: { status: string }) => m.status === "INVITED")).toBe(true);

    await t.owner.post(`${t.base}/members/${inv.body.id}/resend-invite`).expect(204);
    await request(app).get(`/invites/${first}`).expect(404); // the old link stopped working
    await t.owner.delete(`${t.base}/members/${inv.body.id}`).expect(204);
    expect(await prisma.invite.count()).toBe(0);
  });
});

describe("handling lock", () => {
  it("gives the chat to the first person and keeps others out", async () => {
    const t = await team();
    const c = `${t.base}/conversations/${t.conversationId}`;
    await t.staff.post(`${c}/take-over`).expect(200);
    const second = await t.staff2.post(`${c}/take-over`).expect(409);
    expect(second.body.error).toMatchObject({ code: "conversation_taken", message: "Staff is already handling this chat" });

    await t.staff2.get(c).expect(403).then((r) => expect(r.body.error.code).toBe("conversation_locked"));
    await t.manager.get(c).expect(200); // view-locked: read only
    await t.owner.get(c).expect(200);

    await t.staff2.post(`${c}/messages`).send({ text: "hello" }).expect(409);
    await t.manager.post(`${c}/resume`).expect(409);
    await t.staff.post(`${c}/messages`).send({ text: "hello" }).expect(201);
  });

  it("hands a chat back to the queue and tells the others", async () => {
    const t = await team();
    const c = `${t.base}/conversations/${t.conversationId}`;
    await t.staff.post(`${c}/take-over`).expect(200);
    await t.staff2.post(`${c}/hand-back`).expect(409);
    const back = await t.staff.post(`${c}/hand-back`).expect(200);
    expect(back.body).toMatchObject({ state: "NEEDS_PERSON", takenOverBy: null });

    const detail = await t.staff2.get(c).expect(200);
    expect(detail.body.timeline.at(-1)).toMatchObject({ kind: "event", type: "HANDED_BACK" });
    const note = await t.staff2.get(`${t.base}/notifications`).expect(200);
    expect(note.body.items[0]).toMatchObject({ type: "HANDED_BACK", conversationId: t.conversationId });
    expect((await t.staff.get(`${t.base}/notifications`)).body.items).toHaveLength(0); // not for the person who did it

    // The owner can release a chat someone else is handling.
    await t.staff2.post(`${c}/take-over`).expect(200);
    await t.owner.post(`${c}/hand-back`).expect(200);
  });
});

describe("notifications", () => {
  it("lists, marks read and respects per-person settings", async () => {
    const t = await team();
    const { notifyNeedsPerson } = await import("../notifications/index.js");
    await t.staff2.patch(`${t.base}/notifications/settings`).send({ needsPerson: false }).expect(200);
    await notifyNeedsPerson(t.business.id, t.conversationId);

    const mine = await t.staff.get(`${t.base}/notifications`).expect(200);
    expect(mine.body.unread).toBe(1);
    expect(mine.body.items[0]).toMatchObject({ type: "NEEDS_PERSON", conversationId: t.conversationId, text: 'Ifeoma needs a person: asked about "payment"' });
    expect((await t.staff2.get(`${t.base}/notifications`)).body.items).toHaveLength(0);

    await t.staff.post(`${t.base}/notifications/read`).send({ ids: [mine.body.items[0].id] }).expect(204);
    expect((await t.staff.get(`${t.base}/notifications?unread=true`)).body).toMatchObject({ items: [], unread: 0 });
    expect((await t.staff2.get(`${t.base}/notifications/settings`)).body).toMatchObject({ needsPerson: false, sound: true });
  });

  it("stores and removes a push subscription", async () => {
    const t = await team();
    const sub = { endpoint: "https://push.example/abc", keys: { p256dh: "p256", auth: "auth" } };
    await t.staff.post("/push/subscribe").send(sub).expect(204);
    expect(await prisma.pushSubscription.count()).toBe(1);
    expect((await t.staff.get("/push/public-key")).body).toEqual({ key: null });
    await t.staff.delete("/push/subscribe").send({ endpoint: sub.endpoint }).expect(204);
    expect(await prisma.pushSubscription.count()).toBe(0);
    await request(app).post("/push/subscribe").send(sub).expect(401);
  });
});

describe("welcome tour", () => {
  it("records the first completion only", async () => {
    const u = await createUser("New");
    await prisma.user.update({ where: { id: u.id }, data: { tourCompletedAt: null } });
    const agent = await signIn(u.email);
    expect((await agent.get("/auth/me")).body.user.tourCompletedAt).toBeNull();
    const first = (await agent.patch("/auth/me").send({ tourCompleted: true }).expect(200)).body.user.tourCompletedAt;
    expect(first).not.toBeNull();
    expect((await agent.patch("/auth/me").send({ tourCompleted: true }).expect(200)).body.user.tourCompletedAt).toBe(first);
  });
});
