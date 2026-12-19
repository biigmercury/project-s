import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import { prisma } from "../db/prisma.js";
import { addMember, createBusiness, createUser, resetDb } from "../../test/db.js";
import { jobs } from "../../test/fakes.js";
import { createApp } from "./app.js";

const app = createApp();

async function signIn(email: string, password = "password123") {
  const agent = request.agent(app);
  await agent.post("/auth/login").send({ email, password }).expect(200);
  return agent;
}

/** A business with an owner, a staff member, and one conversation from a customer. */
async function world(name = "Skillboost") {
  const business = await createBusiness(name);
  const owner = await createUser(`${name} Owner`);
  const staff = await createUser(`${name} Staff`);
  await addMember(business.id, owner.id, "OWNER");
  await addMember(business.id, staff.id, "STAFF");
  const lead = await prisma.lead.create({
    data: {
      businessId: business.id,
      whatsappId: `${name}-cust@s.whatsapp.net`,
      phone: "+2348030000101",
      profileName: "Ifeoma",
      lastMessageAt: new Date(),
      conversation: { create: { businessId: business.id, lastMessageAt: new Date() } },
    },
    include: { conversation: true },
  });
  await prisma.message.create({
    data: { businessId: business.id, conversationId: lead.conversation!.id, direction: "INBOUND", senderType: "CUSTOMER", text: "Can I pay half now?", sendState: "RECEIVED" },
  });
  return {
    business,
    owner,
    staff,
    lead,
    conversationId: lead.conversation!.id,
    ownerAgent: await signIn(owner.email),
    staffAgent: await signIn(staff.email),
  };
}

beforeEach(resetDb);

describe("auth", () => {
  it("signs in, returns workspaces and role, and signs out", async () => {
    const w = await world();
    const res = await w.ownerAgent.get("/auth/me").expect(200);
    expect(res.body.businesses).toEqual([
      expect.objectContaining({ id: w.business.id, name: "Skillboost", slug: w.business.slug, role: "OWNER", roleId: "OWNER", roleName: "Owner" }),
    ]);
    expect(res.body.businesses[0].permissions).toContain("members:manage");
    await w.ownerAgent.post("/auth/logout").expect(204);
  });

  it("rejects a wrong password", async () => {
    const u = await createUser();
    await request(app).post("/auth/login").send({ email: u.email, password: "nope12345" }).expect(401);
  });

  it("changing the password ends other sessions", async () => {
    const w = await world();
    const other = await signIn(w.owner.email);
    await w.ownerAgent.post("/auth/change-password").send({ currentPassword: "password123", newPassword: "newpass456" }).expect(204);
    await w.ownerAgent.get("/auth/me").expect(200); // this session got a fresh cookie
    await other.get("/auth/me").expect(401);
    await signIn(w.owner.email, "newpass456");
  });

  it("enforces password strength", async () => {
    const w = await world();
    const res = await w.ownerAgent.post("/auth/change-password").send({ currentPassword: "password123", newPassword: "short" }).expect(400);
    expect(res.body.error.code).toBe("validation_error");
  });
});

describe("tenant isolation (FR-02)", () => {
  it("one business can't read, change, export or delete another's data", async () => {
    const a = await world("Alpha");
    const b = await world("Beta");
    const asA = a.ownerAgent;
    const bid = b.business.id;

    // Everything under another business id looks like it doesn't exist.
    for (const path of [`/businesses/${bid}/conversations`, `/businesses/${bid}/leads/${b.lead.id}`, `/businesses/${bid}/replies`, `/businesses/${bid}/settings`, `/businesses/${bid}/stats`]) {
      await asA.get(path).expect(404);
    }
    await asA.patch(`/businesses/${bid}/leads/${b.lead.id}`).send({ name: "x" }).expect(404);
    await asA.delete(`/businesses/${bid}/leads/${b.lead.id}`).expect(404);

    // Using one's own business id with the other's record ids finds nothing.
    const aid = a.business.id;
    await asA.get(`/businesses/${aid}/conversations/${b.conversationId}`).expect(404);
    await asA.post(`/businesses/${aid}/conversations/${b.conversationId}/take-over`).expect(404);
    await asA.patch(`/businesses/${aid}/leads/${b.lead.id}`).send({ name: "x" }).expect(404);
    await asA.delete(`/businesses/${aid}/leads/${b.lead.id}`).expect(404);
    const csv = await asA.get(`/businesses/${aid}/leads/export.csv?ids=${b.lead.id}`).expect(200);
    expect(csv.text).not.toContain("+2348030000101".slice(1)); // header only

    const list = await asA.get(`/businesses/${aid}/conversations`).expect(200);
    expect(list.body.items.map((c: { id: string }) => c.id)).toEqual([a.conversationId]);

    // Nothing in B changed.
    const untouched = await prisma.lead.findUniqueOrThrow({ where: { id: b.lead.id } });
    expect(untouched.name).toBeNull();
  });

  it("can't assign a lead to someone outside the business", async () => {
    const a = await world("Alpha");
    const b = await world("Beta");
    await a.ownerAgent.patch(`/businesses/${a.business.id}/leads/${a.lead.id}`).send({ assigneeId: b.staff.id }).expect(400);
  });
});

describe("conversations", () => {
  it("lists with state, last message and filters", async () => {
    const w = await world();
    const base = `/businesses/${w.business.id}/conversations`;
    const res = await w.staffAgent.get(base).expect(200);
    expect(res.body.items[0]).toMatchObject({
      id: w.conversationId,
      state: "AUTO_REPLYING",
      lead: { displayName: "Ifeoma", status: "NEW" },
      lastMessage: { text: "Can I pay half now?", senderType: "CUSTOMER" },
      lastReplyFailed: false,
    });
    expect((await w.staffAgent.get(`${base}?search=803000`).expect(200)).body.items).toHaveLength(1);
    expect((await w.staffAgent.get(`${base}?search=nobody`).expect(200)).body.items).toHaveLength(0);
    expect((await w.staffAgent.get(`${base}?status=CONVERTED`).expect(200)).body.items).toHaveLength(0);
    expect((await w.staffAgent.get(`${base}?assignee=unassigned`).expect(200)).body.items).toHaveLength(1);
  });

  it("puts conversations that need a person first and counts them", async () => {
    const w = await world();
    const second = await prisma.lead.create({
      data: { businessId: w.business.id, whatsappId: "kemi@s.whatsapp.net", conversation: { create: { businessId: w.business.id, mode: "NEEDS_PERSON", handoffReason: "Asked about \"payment\"", lastMessageAt: new Date(Date.now() - 3_600_000) } } },
      include: { conversation: true },
    });
    const res = await w.ownerAgent.get(`/businesses/${w.business.id}/conversations`).expect(200);
    expect(res.body.items[0]).toMatchObject({ id: second.conversation!.id, state: "NEEDS_PERSON", handoffReason: "Asked about \"payment\"" });
    const summary = await w.ownerAgent.get(`/businesses/${w.business.id}/conversations/summary`).expect(200);
    expect(summary.body).toMatchObject({ needsPerson: 1, total: 2 });
  });

  it("take over → reply → resume, with a timeline", async () => {
    const w = await world();
    const base = `/businesses/${w.business.id}/conversations/${w.conversationId}`;

    await w.staffAgent.post(`${base}/messages`).send({ text: "Hi" }).expect(409); // must take over first

    const taken = await w.staffAgent.post(`${base}/take-over`).expect(200);
    expect(taken.body).toMatchObject({ state: "PERSON_HANDLING", takenOverBy: { id: w.staff.id } });

    const sent = await w.staffAgent.post(`${base}/messages`).send({ text: "Yes, you can pay in two parts." }).expect(201);
    expect(sent.body).toMatchObject({ senderType: "USER", sendState: "PENDING", sender: { id: w.staff.id } });
    expect(jobs.filter((j) => j.queue === "outbound-send").map((j) => j.data.messageId)).toEqual([sent.body.id]);

    const resumed = await w.staffAgent.post(`${base}/resume`).expect(200);
    expect(resumed.body.state).toBe("AUTO_REPLYING");

    const detail = await w.staffAgent.get(base).expect(200);
    const kinds = detail.body.timeline.map((t: { kind: string; type?: string; senderType?: string }) => t.type ?? t.senderType);
    expect(kinds).toEqual(["CUSTOMER", "TAKEN_OVER", "USER", "RESUMED"]);
    expect(detail.body.lead.status).toBe("ENGAGED"); // staff replied to a new lead
  });

  it("retries only failed messages", async () => {
    const w = await world();
    const m = await prisma.message.create({
      data: { businessId: w.business.id, conversationId: w.conversationId, direction: "OUTBOUND", senderType: "AUTOMATION", text: "x", sendState: "FAILED", error: "socket closed" },
    });
    const base = `/businesses/${w.business.id}/conversations/${w.conversationId}`;
    const list = await w.ownerAgent.get(`/businesses/${w.business.id}/conversations`).expect(200);
    expect(list.body.items[0].lastReplyFailed).toBe(true);
    await w.ownerAgent.post(`${base}/messages/${m.id}/retry`).expect(202);
    await w.ownerAgent.post(`${base}/messages/${m.id}/retry`).expect(409); // now pending
  });

  it("close and reopen", async () => {
    const w = await world();
    const base = `/businesses/${w.business.id}/conversations/${w.conversationId}`;
    expect((await w.ownerAgent.post(`${base}/close`).expect(200)).body.state).toBe("CLOSED");
    expect((await w.ownerAgent.post(`${base}/reopen`).expect(200)).body.state).toBe("AUTO_REPLYING");
  });
});

describe("leads", () => {
  it("follow-up needs an assignee and a due date, then shows in the queue", async () => {
    const w = await world();
    const path = `/businesses/${w.business.id}/leads/${w.lead.id}`;
    await w.staffAgent.patch(path).send({ status: "FOLLOW_UP" }).expect(400);
    const due = new Date(Date.now() - 86_400_000 * 2).toISOString();
    const res = await w.staffAgent.patch(path).send({ status: "FOLLOW_UP", assigneeId: w.staff.id, followUpDueAt: due }).expect(200);
    expect(res.body).toMatchObject({ status: "FOLLOW_UP", followUpState: "OVERDUE", assignee: { id: w.staff.id }, statusSetBy: { id: w.staff.id } });

    const queue = await w.staffAgent.get(`/businesses/${w.business.id}/leads/follow-ups?assignee=me`).expect(200);
    expect(queue.body.items.map((l: { id: string }) => l.id)).toEqual([w.lead.id]);

    await w.staffAgent.patch(path).send({ status: "CONVERTED" }).expect(200);
    const after = await w.staffAgent.get(`/businesses/${w.business.id}/leads/follow-ups`).expect(200);
    expect(after.body.items).toHaveLength(0);
  });

  it("exports CSV safely", async () => {
    const w = await world();
    await prisma.lead.update({ where: { id: w.lead.id }, data: { name: "=HYPERLINK(\"x\")", notes: "says \"hi\", twice" } });
    const res = await w.ownerAgent.get(`/businesses/${w.business.id}/leads/export.csv?includeMessages=true`).expect(200);
    expect(res.headers["content-type"]).toContain("text/csv");
    expect(res.text).toContain("'=HYPERLINK"); // formula neutralized
    expect(res.text).toContain('"says ""hi"", twice"');
    expect(res.text).toContain("Can I pay half now?");
  });

  it("exports one chat as a single table, in the business's time zone", async () => {
    const w = await world();
    const other = await world("Other"); // another business's chat must not leak in
    await prisma.message.createMany({
      data: [
        { businessId: w.business.id, conversationId: w.conversationId, direction: "OUTBOUND", senderType: "AUTOMATION", text: "=1+1 is not a formula", sendState: "SENT", createdAt: new Date("2030-01-15T10:00:00Z") },
        { businessId: w.business.id, conversationId: w.conversationId, direction: "OUTBOUND", senderType: "USER", sentById: w.staff.id, text: "Yes, \"half\" is fine", sendState: "FAILED", createdAt: new Date("2030-01-15T10:05:00Z") },
      ],
    });
    const path = `/businesses/${w.business.id}/leads/${w.lead.id}/export.csv`;
    const res = await w.staffAgent.get(path).expect(200);
    expect(res.headers["content-disposition"]).toMatch(/filename="chat-ifeoma-2348030000101-\d{4}-\d{2}-\d{2}\.csv"/);
    const lines = res.text.replace(/^﻿/, "").split("\r\n");
    expect(lines[0]).toBe("Customer,Phone,Time,From,Sender,Message,Status");
    expect(lines).toHaveLength(4); // header + 3 messages, nothing from the other business
    expect(lines[1]).toMatch(/^Ifeoma,'\+2348030000101,.*,Customer,Ifeoma,Can I pay half now\?,Received$/);
    expect(lines[2]).toBe("Ifeoma,'+2348030000101,2030-01-15 11:00,Auto-reply,Auto-reply,'=1+1 is not a formula,Sent"); // Lagos is UTC+1
    expect(lines[3]).toBe(`Ifeoma,'+2348030000101,2030-01-15 11:05,Team,${w.staff.name},"Yes, ""half"" is fine",Not sent`);
    await w.ownerAgent.get(`/businesses/${w.business.id}/leads/${other.lead.id}/export.csv`).expect(404);
    expect(await prisma.auditLog.count({ where: { action: "lead.export_chat", target: w.lead.id } })).toBe(1);
  });

  it("only owners can delete, and deletion removes messages", async () => {
    const w = await world();
    const path = `/businesses/${w.business.id}/leads/${w.lead.id}`;
    await w.staffAgent.delete(path).expect(403);
    await w.ownerAgent.delete(path).expect(204);
    expect(await prisma.message.count({ where: { conversationId: w.conversationId } })).toBe(0);
    const audit = await prisma.auditLog.findFirstOrThrow({ where: { action: "lead.delete" } });
    expect(audit.target).toBe(w.lead.id);
  });
});

describe("reply library and settings", () => {
  it("owner manages replies; keywords can't be shared; staff can only read", async () => {
    const w = await world();
    const base = `/businesses/${w.business.id}/replies`;
    const body = { title: "UI/UX Training", body: "*UI/UX* details", menuLabel: "UI/UX Design", keywords: ["UI UX", "product design"] };
    await w.staffAgent.post(base).send(body).expect(403);
    const created = await w.ownerAgent.post(base).send(body).expect(201);
    expect(created.body).toMatchObject({ menuOrder: 6, keywords: ["product design", "ui ux"] });

    const clash = await w.ownerAgent.post(base).send({ ...body, title: "Other", keywords: ["cyber"] }).expect(409);
    expect(clash.body.error.message).toContain("Cybersecurity Training");

    await w.ownerAgent.patch(`${base}/${created.body.id}`).send({ active: false }).expect(200);
    const list = await w.staffAgent.get(base).expect(200);
    expect(list.body.items).toHaveLength(6);

    const test = await w.staffAgent.post(`${base}/test`).send({ text: "Tell me about cyber security" }).expect(200);
    expect(test.body).toMatchObject({ outcome: "replies", messages: [{ title: "Cybersecurity Training", matchedKeyword: "cyber security" }] });

    const order = list.body.items.map((r: { id: string }) => r.id).reverse();
    await w.ownerAgent.put(`${base}/order`).send({ order }).expect(204);
    const menu = await w.ownerAgent.post(`${base}/test`).send({ text: "hello" }).expect(200);
    expect(menu.body.messages[0].text).toMatch(/1\. Basic Computer Training/);
  });

  it("validates settings", async () => {
    const w = await world();
    const base = `/businesses/${w.business.id}/settings`;
    await w.staffAgent.patch(base).send({ autoReplyEnabled: false }).expect(403);
    await w.ownerAgent.patch(base).send({ timezone: "Mars/Olympus" }).expect(400);
    await w.ownerAgent.patch(base).send({ businessHours: { mon: { open: "25:00", close: "17:00" } } }).expect(400);
    const ok = await w.ownerAgent
      .patch(base)
      .send({ businessHoursEnabled: true, businessHours: { sat: { open: "10:00", close: "14:00" } }, welcomeMenuIntro: "Hi! Reply with a number:" })
      .expect(200);
    expect(ok.body).toMatchObject({ businessHoursEnabled: true, welcomeMenuIntro: "Hi! Reply with a number:" });
  });
});

describe("workspaces and members (FR-01)", () => {
  it("creates a workspace with the creator as owner", async () => {
    const u = await createUser("Founder");
    const agent = await signIn(u.email);
    const res = await agent.post("/businesses").send({ name: "Glow Skincare Lagos" }).expect(201);
    expect(res.body.business).toMatchObject({ name: "Glow Skincare Lagos", slug: "glow-skincare-lagos", role: "OWNER" });
    const settings = await prisma.businessSettings.findUnique({ where: { businessId: res.body.business.id } });
    expect(settings).not.toBeNull();
  });

  it("owner invites staff by email; staff can't manage members", async () => {
    const w = await world();
    const base = `/businesses/${w.business.id}/members`;
    await w.staffAgent.post(`${base}/invite`).send({ email: "x@test.local", roleId: "STAFF" }).expect(403);
    const invited = await w.ownerAgent.post(`${base}/invite`).send({ email: "Tunde@Test.local", roleId: "STAFF" }).expect(201);
    expect(invited.body).toMatchObject({ email: "tunde@test.local", role: "STAFF", status: "INVITED" });
    await w.ownerAgent.post(`${base}/invite`).send({ email: w.staff.email, roleId: "STAFF" }).expect(409);
  });

  it("keeps at least one owner", async () => {
    const w = await world();
    const base = `/businesses/${w.business.id}/members`;
    await w.ownerAgent.patch(`${base}/${w.owner.id}`).send({ roleId: "STAFF" }).expect(409);
    await w.ownerAgent.delete(`${base}/${w.owner.id}`).expect(409);
  });

  it("removing a member unassigns their leads, returns their chats to the queue and ends their session", async () => {
    const w = await world();
    await w.staffAgent.post(`/businesses/${w.business.id}/conversations/${w.conversationId}/take-over`).expect(200);
    await prisma.lead.update({ where: { id: w.lead.id }, data: { assigneeId: w.staff.id } });

    await w.ownerAgent.delete(`/businesses/${w.business.id}/members/${w.staff.id}`).expect(204);

    const c = await prisma.conversation.findUniqueOrThrow({ where: { id: w.conversationId }, include: { lead: true } });
    expect(c).toMatchObject({ mode: "NEEDS_PERSON", takenOverById: null });
    expect(c.lead.assigneeId).toBeNull();
    await w.staffAgent.get("/auth/me").expect(401);
  });
});

describe("whatsapp and stats", () => {
  it("queues connection commands for owners and shows the QR while waiting", async () => {
    const w = await world();
    const base = `/businesses/${w.business.id}/whatsapp`;
    await w.staffAgent.post(`${base}/connect`).expect(403);
    await w.ownerAgent.post(`${base}/connect`).expect(202);
    expect(jobs.filter((j) => j.queue === "connection-commands").map((j) => j.data)).toEqual([{ businessId: w.business.id, action: "connect" }]);

    await prisma.whatsAppConnection.update({ where: { businessId: w.business.id }, data: { status: "WAITING_QR" } });
    const { redisStore } = await import("../../test/fakes.js");
    redisStore.set(`wa:qr:${w.business.id}`, "data:image/png;base64,AAA");
    const res = await w.staffAgent.get(base).expect(200);
    expect(res.body).toMatchObject({ status: "WAITING_QR", qr: "data:image/png;base64,AAA" });
  });

  it("links by phone number: owner-only, validates the number, queues it and shows the code", async () => {
    const w = await world();
    const base = `/businesses/${w.business.id}/whatsapp`;
    await w.staffAgent.post(`${base}/pair`).send({ phone: "+234 801 234 5678" }).expect(403);
    await w.ownerAgent.post(`${base}/pair`).send({ phone: "0801 234 5678" }).expect(400); // no country code
    await w.ownerAgent.post(`${base}/pair`).send({ phone: "12" }).expect(400);
    await w.ownerAgent.post(`${base}/pair`).send({ phone: "+234 801 234 5678" }).expect(202);
    expect(jobs.filter((j) => j.queue === "connection-commands").map((j) => j.data)).toEqual([
      { businessId: w.business.id, action: "pair", phone: "2348012345678" },
    ]);

    await prisma.whatsAppConnection.update({ where: { businessId: w.business.id }, data: { status: "WAITING_QR" } });
    const { redisStore } = await import("../../test/fakes.js");
    redisStore.set(`wa:pair:${w.business.id}`, "ABCD-1234");
    const res = await w.staffAgent.get(base).expect(200);
    expect(res.body).toMatchObject({ status: "WAITING_QR", pairingCode: "ABCD-1234" });

    await prisma.whatsAppConnection.update({ where: { businessId: w.business.id }, data: { status: "CONNECTED" } });
    await w.ownerAgent.post(`${base}/pair`).send({ phone: "+234 801 234 5678" }).expect(409);
    expect((await w.staffAgent.get(base).expect(200)).body.pairingCode).toBeNull();
  });

  it("summarizes activity and lists unmatched messages", async () => {
    const w = await world();
    const reply = await prisma.reply.findFirstOrThrow({ where: { businessId: w.business.id, title: "Data Analytics Training" } });
    const inbound = await prisma.message.findFirstOrThrow({ where: { conversationId: w.conversationId } });
    await prisma.replyLog.createMany({
      data: [
        { businessId: w.business.id, conversationId: w.conversationId, kind: "REPLY", replyId: reply.id },
        { businessId: w.business.id, conversationId: w.conversationId, kind: "REPLY", replyId: reply.id },
        { businessId: w.business.id, conversationId: w.conversationId, kind: "MENU", unmatched: true, messageId: inbound.id },
      ],
    });
    const stats = await w.ownerAgent.get(`/businesses/${w.business.id}/stats?period=7d`).expect(200);
    expect(stats.body.automation).toMatchObject({ repliesSent: 2, menusSent: 1 });
    expect(stats.body.topReplies).toEqual([{ replyId: reply.id, title: "Data Analytics Training", count: 2 }]);

    const unmatched = await w.ownerAgent.get(`/businesses/${w.business.id}/stats/unmatched`).expect(200);
    expect(unmatched.body.items).toEqual([expect.objectContaining({ text: "Can I pay half now?", outcome: "MENU", leadName: "Ifeoma" })]);
  });
});
