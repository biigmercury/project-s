// Contacts (every lead is a contact), contact lists and file import.
import { Router } from "express";
import multer from "multer";
import { z } from "zod";
import { prisma } from "../../db/prisma.js";
import { detectKind, parseContacts } from "../../contacts/parse.js";
import { jidFor, normalizePhone } from "../../contacts/phone.js";
import type { Prisma } from "../../generated/prisma/client.js";
import { notifyUsers } from "../../notifications/index.js";
import { publish } from "../../realtime/events.js";
import { requirePermission } from "../auth.js";
import { badRequest, conflict, ctx, HttpError, notFound, param, parse } from "../http.js";
import { perUser } from "../rateLimit.js";

export const contactsRouter = Router({ mergeParams: true });
export const listsRouter = Router({ mergeParams: true });

const IMPORT_MINUTES = 30;
const MAX_ROWS = 100_000;
const CHUNK = 1000;
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024, files: 1 } });

type RowStatus = "new" | "duplicate" | "invalid";
interface StoredRow {
  name: string;
  phone: string; // normalised, or the raw text when invalid
  status: RowStatus;
  reason?: string;
}

// ---------------------------------------------------------------- contacts

contactsRouter.get("/", async (req, res) => {
  const { businessId } = ctx(req);
  const q = parse(
    z.object({
      search: z.string().trim().max(100).optional(),
      listId: z.string().optional(),
      optIn: z.enum(["OPTED_IN", "UNKNOWN", "OPTED_OUT"]).optional(),
      limit: z.coerce.number().int().min(1).max(200).default(50),
      cursor: z.string().optional(),
    }),
    req.query,
  );
  const where: Prisma.LeadWhereInput = { businessId };
  if (q.optIn) where.optIn = q.optIn;
  if (q.listId) where.listMembers = { some: { listId: q.listId } };
  if (q.search) {
    where.OR = [
      { name: { contains: q.search, mode: "insensitive" } },
      { profileName: { contains: q.search, mode: "insensitive" } },
      // "0803…" matches +234803…: drop a leading zero before comparing.
      ...(q.search.replace(/\D/g, "").length >= 3 ? [{ phone: { contains: q.search.replace(/\D/g, "").replace(/^0+/, "") } }] : []),
    ];
  }
  const [rows, total] = await Promise.all([
    prisma.lead.findMany({
      where,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: q.limit + 1,
      ...(q.cursor ? { cursor: { id: q.cursor }, skip: 1 } : {}),
      include: { listMembers: { select: { listId: true } }, conversation: { select: { id: true } } },
    }),
    prisma.lead.count({ where }),
  ]);
  const page = rows.slice(0, q.limit);
  res.json({
    items: page.map((l) => ({
      id: l.id,
      name: l.name ?? l.profileName ?? null,
      phone: l.phone,
      optIn: l.optIn,
      optInSource: l.optInSource,
      listIds: l.listMembers.map((m) => m.listId),
      conversationId: l.conversation?.id ?? null,
      createdAt: l.createdAt,
    })),
    nextCursor: rows.length > q.limit ? page[page.length - 1].id : null,
    total,
  });
});

// ---------------------------------------------------------------- import

contactsRouter.post(
  "/import/preview",
  requirePermission("contacts:import"),
  perUser("import", 3_600_000, 30),
  (req, res, next) =>
    upload.single("file")(req, res, (err: unknown) => {
      if (err instanceof multer.MulterError) {
        return next(new HttpError(400, err.code === "LIMIT_FILE_SIZE" ? "file: That file is over 5 MB" : "file: Could not read the upload", "validation_error"));
      }
      next(err);
    }),
  async (req, res) => {
    const { businessId, userId } = ctx(req);
    const file = req.file;
    if (!file) throw badRequest("file: Choose a file to import");
    const kind = detectKind(file.originalname);
    if (!kind) throw badRequest("file: Use a CSV, Excel (.xlsx) or vCard (.vcf) file");

    let raw;
    try {
      raw = await parseContacts(kind, file.buffer);
    } catch {
      throw badRequest("file: We couldn't read that file. Check it isn't damaged or password protected");
    }
    if (raw.length === 0) throw badRequest("file: No phone numbers found. The file needs a column named phone");
    if (raw.length > MAX_ROWS) throw badRequest(`file: Too many rows (limit ${MAX_ROWS.toLocaleString()})`);

    const normalised = raw.map((r) => ({ name: r.name.slice(0, 120), phone: normalizePhone(r.phone), original: r.phone }));
    const phones = [...new Set(normalised.map((r) => r.phone).filter((p): p is string => !!p))];
    const existing = new Set<string>();
    for (let i = 0; i < phones.length; i += 5000) {
      const found = await prisma.lead.findMany({ where: { businessId, phone: { in: phones.slice(i, i + 5000) } }, select: { phone: true } });
      for (const f of found) if (f.phone) existing.add(f.phone);
    }
    const seen = new Set<string>();
    const rows: StoredRow[] = normalised.map((r) => {
      if (!r.phone) return { name: r.name, phone: r.original, status: "invalid", reason: "Not a valid phone number" };
      if (seen.has(r.phone)) return { name: r.name, phone: r.phone, status: "duplicate", reason: "Listed twice in the file" };
      seen.add(r.phone);
      if (existing.has(r.phone)) return { name: r.name, phone: r.phone, status: "duplicate", reason: "Already in your contacts" };
      return { name: r.name, phone: r.phone, status: "new" };
    });

    const batch = await prisma.importBatch.create({
      data: {
        businessId,
        createdById: userId,
        fileName: file.originalname.slice(0, 200),
        fileType: kind,
        rows: rows as unknown as Prisma.InputJsonValue,
        expiresAt: new Date(Date.now() + IMPORT_MINUTES * 60_000),
      },
    });
    const count = (s: RowStatus) => rows.filter((r) => r.status === s).length;
    res.json({
      importId: batch.id,
      fileName: batch.fileName,
      fileType: kind,
      total: rows.length,
      new: count("new"),
      duplicates: count("duplicate"),
      invalid: count("invalid"),
      sample: rows.slice(0, 8),
    });
  },
);

contactsRouter.post("/import/confirm", requirePermission("contacts:import"), async (req, res) => {
  const { businessId, userId } = ctx(req);
  const body = parse(
    z.object({
      importId: z.string().min(1),
      listId: z.string().min(1).optional(),
      newListName: z.string().trim().min(1).max(60).optional(),
      messagedFirst: z.boolean(),
    }),
    req.body,
  );
  const batch = await prisma.importBatch.findFirst({ where: { id: body.importId, businessId } });
  if (!batch || batch.expiresAt < new Date()) throw badRequest("importId: This import has expired. Upload the file again");
  if (batch.createdById !== userId) throw badRequest("importId: This import belongs to someone else");

  let listId: string | null = null;
  if (body.listId) {
    const list = await prisma.contactList.findFirst({ where: { id: body.listId, businessId } });
    if (!list) throw badRequest("listId: That list does not exist");
    listId = list.id;
  } else if (body.newListName) {
    if (await prisma.contactList.findUnique({ where: { businessId_name: { businessId, name: body.newListName } } })) {
      throw conflict("A list with this name already exists");
    }
    listId = (await prisma.contactList.create({ data: { businessId, name: body.newListName } })).id;
  }

  const rows = batch.rows as unknown as StoredRow[];
  const optIn = body.messagedFirst ? ("OPTED_IN" as const) : ("UNKNOWN" as const);
  const optInSource = body.messagedFirst ? `Messaged first (imported: ${batch.fileName})` : `Imported: ${batch.fileName}`;
  const now = new Date();
  let added = 0;
  let updated = 0;
  let skipped = rows.filter((r) => r.status === "invalid").length;

  const toCreate = rows.filter((r) => r.status === "new");
  const dups = rows.filter((r) => r.status === "duplicate" && r.reason === "Already in your contacts");
  skipped += rows.filter((r) => r.status === "duplicate" && r.reason !== "Already in your contacts").length;

  for (let i = 0; i < toCreate.length; i += CHUNK) {
    const chunk = toCreate.slice(i, i + CHUNK);
    const made = await prisma.lead.createManyAndReturn({
      data: chunk.map((r) => ({
        businessId,
        whatsappId: jidFor(r.phone),
        phone: r.phone,
        name: r.name || null,
        source: "Imported",
        optIn,
        optInSource,
        optInAt: now,
      })),
      skipDuplicates: true,
      select: { id: true },
    });
    await prisma.conversation.createMany({ data: made.map((l) => ({ businessId, leadId: l.id, mode: "AUTO" as const })), skipDuplicates: true });
    if (listId) await prisma.listMember.createMany({ data: made.map((l) => ({ listId: listId!, leadId: l.id })), skipDuplicates: true });
    added += made.length;
    skipped += chunk.length - made.length; // a number that appeared since the preview
  }

  for (let i = 0; i < dups.length; i += CHUNK) {
    const found = await prisma.lead.findMany({
      where: { businessId, phone: { in: dups.slice(i, i + CHUNK).map((r) => r.phone) } },
      select: { id: true, optIn: true },
    });
    // People who opted out never go back on a list, whatever the file says.
    const usable = found.filter((l) => l.optIn !== "OPTED_OUT");
    skipped += found.length - usable.length;
    if (listId) await prisma.listMember.createMany({ data: usable.map((l) => ({ listId: listId!, leadId: l.id })), skipDuplicates: true });
    if (body.messagedFirst) {
      const unknown = usable.filter((l) => l.optIn === "UNKNOWN").map((l) => l.id);
      if (unknown.length) await prisma.lead.updateMany({ where: { id: { in: unknown } }, data: { optIn: "OPTED_IN", optInSource, optInAt: now } });
    }
    updated += usable.length;
  }

  await prisma.importBatch.delete({ where: { id: batch.id } });
  await prisma.auditLog.create({ data: { businessId, actorId: userId, action: "contacts.import", target: `${batch.fileName}:${added}` } });
  await notifyUsers(businessId, [userId], {
    type: "IMPORT_DONE",
    text: `Imported ${added.toLocaleString()} contact${added === 1 ? "" : "s"} from ${batch.fileName}`,
    conversationId: null,
  });
  publish(businessId, { type: "contacts.updated" });
  res.json({ added, updated, skipped, listId });
});

// ---------------------------------------------------------------- lists

const listName = z.object({ name: z.string().trim().min(1).max(60) });

async function summary(businessId: string, listId?: string) {
  const lists = await prisma.contactList.findMany({
    where: { businessId, ...(listId ? { id: listId } : {}) },
    orderBy: { createdAt: "asc" },
    include: { _count: { select: { members: true } } },
  });
  const opted = await prisma.listMember.groupBy({
    by: ["listId"],
    where: { list: { businessId }, lead: { optIn: "OPTED_IN" } },
    _count: { _all: true },
  });
  const optedBy = new Map(opted.map((o) => [o.listId, o._count._all]));
  return lists.map((l) => ({
    id: l.id,
    name: l.name,
    contactCount: l._count.members,
    optedInCount: optedBy.get(l.id) ?? 0,
    createdAt: l.createdAt,
  }));
}

listsRouter.get("/", async (req, res) => {
  res.json({ items: await summary(ctx(req).businessId) });
});

listsRouter.post("/", requirePermission("contacts:lists"), async (req, res) => {
  const { businessId } = ctx(req);
  const { name } = parse(listName, req.body);
  if (await prisma.contactList.findUnique({ where: { businessId_name: { businessId, name } } })) throw conflict("A list with this name already exists");
  const list = await prisma.contactList.create({ data: { businessId, name } });
  res.status(201).json((await summary(businessId, list.id))[0]);
});

async function findList(req: Parameters<typeof ctx>[0]) {
  const { businessId } = ctx(req);
  const list = await prisma.contactList.findFirst({ where: { id: param(req, "id"), businessId } });
  if (!list) throw notFound("List not found");
  return list;
}

listsRouter.patch("/:id", requirePermission("contacts:lists"), async (req, res) => {
  const { businessId } = ctx(req);
  const list = await findList(req);
  const { name } = parse(listName, req.body);
  if (name !== list.name && (await prisma.contactList.findUnique({ where: { businessId_name: { businessId, name } } }))) {
    throw conflict("A list with this name already exists");
  }
  await prisma.contactList.update({ where: { id: list.id }, data: { name } });
  res.json((await summary(businessId, list.id))[0]);
});

listsRouter.delete("/:id", requirePermission("contacts:lists"), async (req, res) => {
  const list = await findList(req);
  await prisma.contactList.delete({ where: { id: list.id } }); // members go with it, contacts stay
  res.status(204).end();
});
