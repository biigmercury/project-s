// WhatsApp connection status/QR (FR-04).
import { Router } from "express";
import { z } from "zod";
import { prisma } from "../../db/prisma.js";
import { connectionQueue, pairKey, qrKey, redisConnection } from "../../queue/index.js";
import { requirePermission } from "../auth.js";
import { ctx, HttpError, parse } from "../http.js";
import { perUser } from "../rateLimit.js";

export const whatsappRouter = Router({ mergeParams: true });

const owner = requirePermission("connection:manage");

whatsappRouter.get("/", async (req, res) => {
  const { businessId } = ctx(req);
  const conn = await prisma.whatsAppConnection.findUnique({ where: { businessId } });
  const waiting = conn?.status === "WAITING_QR";
  const qr = waiting ? await redisConnection().get(qrKey(businessId)) : null;
  const pairingCode = waiting ? await redisConnection().get(pairKey(businessId)) : null;
  res.json({
    status: conn?.status ?? "DISCONNECTED",
    phone: conn?.phone ?? null,
    connectedAt: conn?.connectedAt ?? null,
    lastError: conn?.lastError ?? null,
    /** PNG data URL to scan in WhatsApp > Linked devices; refreshes about every 20 seconds. */
    qr,
    /**
     * 8-character code to type into WhatsApp > Linked devices > Link with phone number instead.
     * Appears a few seconds after POST /whatsapp/pair and lasts about two minutes; null otherwise.
     */
    pairingCode,
  });
});

// Numbers. One number per business today; the list lets the app show it the way it will show several.
whatsappRouter.get("/numbers", owner, async (req, res) => {
  const { businessId } = ctx(req);
  const conn = await prisma.whatsAppConnection.findUnique({ where: { businessId } });
  res.json({
    items: conn
      ? [{ id: conn.id, label: "Main number", phone: conn.phone, status: conn.status, provider: "BAILEYS" as const, connectedAt: conn.connectedAt }]
      : [],
  });
});

whatsappRouter.post("/numbers", owner, (_req, _res, next) => {
  next(new HttpError(409, "Adding a second WhatsApp number isn't available yet. Each business uses one number for now.", "conflict"));
});

const connectionLimit = perUser("wa-connection", 10 * 60_000, 10, "Too many connection attempts. Wait a few minutes.");

// Link by phone number: for someone with one phone, who can't scan a QR shown on the same screen.
const pairBody = z.object({
  phone: z
    .string()
    .transform((s) => s.replace(/\D/g, ""))
    .refine((d) => d.length >= 8 && d.length <= 15 && !d.startsWith("0"), "Enter the number with its country code, like +234 801 234 5678"),
});

whatsappRouter.post("/pair", owner, connectionLimit, async (req, res) => {
  const { businessId, userId } = ctx(req);
  const { phone } = parse(pairBody, req.body);
  const conn = await prisma.whatsAppConnection.findUnique({ where: { businessId } });
  if (conn?.status === "CONNECTED") throw new HttpError(409, "A WhatsApp number is already linked. Unlink it first.", "conflict");
  await connectionQueue().add("pair", { businessId, action: "pair", phone }, { attempts: 1 });
  await prisma.auditLog.create({ data: { businessId, actorId: userId, action: "whatsapp.pair" } });
  res.status(202).json({ accepted: true });
});

for (const action of ["connect", "disconnect", "reconnect"] as const) {
  whatsappRouter.post(`/${action}`, owner, connectionLimit, async (req, res) => {
    const { businessId, userId } = ctx(req);
    await connectionQueue().add(action, { businessId, action }, { attempts: 1 });
    await prisma.auditLog.create({ data: { businessId, actorId: userId, action: `whatsapp.${action}` } });
    res.status(202).json({ accepted: true });
  });
}
