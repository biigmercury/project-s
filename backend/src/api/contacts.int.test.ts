import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import { prisma } from "../db/prisma.js";
import { addMember, createBusiness, createUser, resetDb } from "../../test/db.js";
import { createApp } from "./app.js";

const app = createApp();
beforeEach(resetDb);

async function setup() {
  const business = await createBusiness("Skillboost");
  const owner = await createUser("Owner");
  const staff = await createUser("Staff");
  await addMember(business.id, owner.id, "OWNER");
  await addMember(business.id, staff.id, "STAFF");
  const login = async (email: string) => {
    const a = request.agent(app);
    await a.post("/auth/login").send({ email, password: "password123" }).expect(200);
    return a;
  };
  return { business, base: `/businesses/${business.id}`, owner: await login(owner.email), staff: await login(staff.email) };
}

const csv = (text: string, name = "november.csv") => ({ buffer: Buffer.from(text), name });

describe("import", () => {
  it("previews, then confirms into a new list with opt-in rules", async () => {
    const t = await setup();
    // An existing lead who messaged first.
    await prisma.lead.create({
      data: { businessId: t.business.id, whatsappId: "2348030000101@s.whatsapp.net", phone: "+2348030000101", name: "Ifeoma", optIn: "UNKNOWN" },
    });
    const f = csv("Name,Phone\nAda,08030000102\nIfeoma,0803 000 0101\nBad,12\nAda again,+234 803 000 0102\nTunde,8030000103\n");
    await t.staff.post(`${t.base}/contacts/import/preview`).attach("file", f.buffer, f.name).expect(403);

    const preview = await t.owner.post(`${t.base}/contacts/import/preview`).attach("file", f.buffer, f.name).expect(200);
    expect(preview.body).toMatchObject({ fileName: "november.csv", fileType: "csv", total: 5, new: 2, duplicates: 2, invalid: 1 });
    expect(preview.body.sample[0]).toEqual({ name: "Ada", phone: "+2348030000102", status: "new" });
    expect(await prisma.lead.count()).toBe(1); // saved nothing yet

    const done = await t.owner
      .post(`${t.base}/contacts/import/confirm`)
      .send({ importId: preview.body.importId, newListName: "November", messagedFirst: true })
      .expect(200);
    expect(done.body).toMatchObject({ added: 2, updated: 1, skipped: 2 });

    const ada = await prisma.lead.findFirstOrThrow({ where: { phone: "+2348030000102" }, include: { conversation: true } });
    expect(ada).toMatchObject({ name: "Ada", optIn: "OPTED_IN", source: "Imported", whatsappId: "2348030000102@s.whatsapp.net" });
    expect(ada.optInSource).toContain("november.csv");
    expect(ada.conversation).not.toBeNull();
    // The existing UNKNOWN lead is upgraded and added to the list.
    expect((await prisma.lead.findFirstOrThrow({ where: { phone: "+2348030000101" } })).optIn).toBe("OPTED_IN");

    const lists = await t.owner.get(`${t.base}/lists`).expect(200);
    expect(lists.body.items).toEqual([expect.objectContaining({ name: "November", contactCount: 3, optedInCount: 3 })]);
    await t.owner.post(`${t.base}/contacts/import/confirm`).send({ importId: preview.body.importId, listId: done.body.listId, messagedFirst: true }).expect(400); // used up
  });

  it("imports without the 'messaged first' tick as unknown, and never re-adds people who opted out", async () => {
    const t = await setup();
    await prisma.lead.create({
      data: { businessId: t.business.id, whatsappId: "2348030000109@s.whatsapp.net", phone: "+2348030000109", status: "OPTED_OUT", optIn: "OPTED_OUT" },
    });
    const f = csv("phone\n08030000108\n08030000109\n");
    const p = await t.owner.post(`${t.base}/contacts/import/preview`).attach("file", f.buffer, f.name).expect(200);
    const list = await t.owner.post(`${t.base}/lists`).send({ name: "Leads" }).expect(201);
    const done = await t.owner.post(`${t.base}/contacts/import/confirm`).send({ importId: p.body.importId, listId: list.body.id, messagedFirst: false }).expect(200);
    expect(done.body).toMatchObject({ added: 1, updated: 0, skipped: 1 });
    expect((await prisma.lead.findFirstOrThrow({ where: { phone: "+2348030000108" } })).optIn).toBe("UNKNOWN");
    expect((await prisma.lead.findFirstOrThrow({ where: { phone: "+2348030000109" } })).optIn).toBe("OPTED_OUT");
    expect((await t.owner.get(`${t.base}/lists`)).body.items[0]).toMatchObject({ contactCount: 1, optedInCount: 0 });
  });

  it("rejects bad files and expired imports", async () => {
    const t = await setup();
    const bad = await t.owner.post(`${t.base}/contacts/import/preview`).attach("file", Buffer.from("x"), "a.pdf").expect(400);
    expect(bad.body.error.message).toMatch(/^file:/);
    await t.owner.post(`${t.base}/contacts/import/preview`).attach("file", Buffer.from("name\nAda\n"), "a.csv").expect(400);
    await t.owner.post(`${t.base}/contacts/import/preview`).expect(400);

    const p = await t.owner.post(`${t.base}/contacts/import/preview`).attach("file", Buffer.from("phone\n08030000110\n"), "a.csv").expect(200);
    await prisma.importBatch.update({ where: { id: p.body.importId }, data: { expiresAt: new Date(Date.now() - 1000) } });
    const r = await t.owner.post(`${t.base}/contacts/import/confirm`).send({ importId: p.body.importId, messagedFirst: true }).expect(400);
    expect(r.body.error.message).toMatch(/^importId:/);
  });

  it("imports a vCard and handles a few thousand rows", async () => {
    const t = await setup();
    const vcf = "BEGIN:VCARD\nFN:Ada\nTEL:08030000111\nEND:VCARD\n";
    const v = await t.owner.post(`${t.base}/contacts/import/preview`).attach("file", Buffer.from(vcf), "c.vcf").expect(200);
    expect(v.body).toMatchObject({ fileType: "vcf", new: 1 });

    const rows = ["phone,name"];
    for (let i = 0; i < 3000; i++) rows.push(`+2347${String(i).padStart(9, "0")},C${i}`);
    const big = await t.owner.post(`${t.base}/contacts/import/preview`).attach("file", Buffer.from(rows.join("\n")), "big.csv").expect(200);
    expect(big.body.new).toBe(3000);
    const done = await t.owner.post(`${t.base}/contacts/import/confirm`).send({ importId: big.body.importId, newListName: "Big", messagedFirst: true }).expect(200);
    expect(done.body.added).toBe(3000);
    expect(await prisma.conversation.count()).toBe(3000);
  }, 60_000);
});

describe("contacts and lists", () => {
  it("filters, searches and pages contacts", async () => {
    const t = await setup();
    const mk = (n: number, optIn: "OPTED_IN" | "UNKNOWN") =>
      prisma.lead.create({ data: { businessId: t.business.id, whatsappId: `c${n}@s.whatsapp.net`, phone: `+2348030000${n}00`, name: `Person ${n}`, optIn } });
    const [a, b, c] = [await mk(1, "OPTED_IN"), await mk(2, "UNKNOWN"), await mk(3, "OPTED_IN")];
    const list = await t.owner.post(`${t.base}/lists`).send({ name: "VIP" }).expect(201);
    await prisma.listMember.createMany({ data: [a, c].map((l) => ({ listId: list.body.id, leadId: l.id })) });

    const all = await t.staff.get(`${t.base}/contacts?limit=2`).expect(200);
    expect(all.body).toMatchObject({ total: 3 });
    expect(all.body.items).toHaveLength(2);
    const next = await t.staff.get(`${t.base}/contacts?limit=2&cursor=${all.body.nextCursor}`).expect(200);
    expect(next.body.items).toHaveLength(1);
    expect(next.body.nextCursor).toBeNull();

    expect((await t.staff.get(`${t.base}/contacts?optIn=UNKNOWN`)).body.items.map((i: { id: string }) => i.id)).toEqual([b.id]);
    expect((await t.staff.get(`${t.base}/contacts?listId=${list.body.id}`)).body.total).toBe(2);
    expect((await t.staff.get(`${t.base}/contacts?search=person 3`)).body.total).toBe(1);
    expect((await t.staff.get(`${t.base}/contacts?search=0803000020`)).body.total).toBe(1);
    expect((await t.staff.get(`${t.base}/contacts?listId=${list.body.id}`)).body.items[0].listIds).toEqual([list.body.id]);
  });

  it("manages lists without touching contacts", async () => {
    const t = await setup();
    await t.staff.post(`${t.base}/lists`).send({ name: "X" }).expect(403);
    const l = await t.owner.post(`${t.base}/lists`).send({ name: "Alumni" }).expect(201);
    expect(l.body).toMatchObject({ name: "Alumni", contactCount: 0, optedInCount: 0 });
    await t.owner.post(`${t.base}/lists`).send({ name: "Alumni" }).expect(409);
    await t.owner.patch(`${t.base}/lists/${l.body.id}`).send({ name: "Graduates" }).expect(200);
    const lead = await prisma.lead.create({ data: { businessId: t.business.id, whatsappId: "z@s.whatsapp.net" } });
    await prisma.listMember.create({ data: { listId: l.body.id, leadId: lead.id } });
    await t.owner.delete(`${t.base}/lists/${l.body.id}`).expect(204);
    expect(await prisma.lead.count()).toBe(1);
    await t.owner.delete(`${t.base}/lists/${l.body.id}`).expect(404);
  });

  it("filters the dashboard by opt-in and list", async () => {
    const t = await setup();
    const a = await prisma.lead.create({
      data: { businessId: t.business.id, whatsappId: "a@s.whatsapp.net", optIn: "UNKNOWN", conversation: { create: { businessId: t.business.id } } },
      include: { conversation: true },
    });
    await prisma.lead.create({ data: { businessId: t.business.id, whatsappId: "b@s.whatsapp.net", conversation: { create: { businessId: t.business.id } } } });
    const list = await prisma.contactList.create({ data: { businessId: t.business.id, name: "L" } });
    await prisma.listMember.create({ data: { listId: list.id, leadId: a.id } });
    const byOpt = await t.staff.get(`${t.base}/conversations?optIn=UNKNOWN`).expect(200);
    expect(byOpt.body.items.map((i: { id: string }) => i.id)).toEqual([a.conversation!.id]);
    expect((await t.staff.get(`${t.base}/conversations?listId=${list.id}`)).body.items).toHaveLength(1);
  });
});
