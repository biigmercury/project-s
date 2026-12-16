// WhatsApp connection status/QR (FR-04).
import { Router } from "express";
import { prisma } from "../../db/prisma.js";
import { connectionQueue, qrKey, redisConnection } from "../../queue/index.js";
import { requirePermission } from "../auth.js";
import { ctx, HttpError } from "../http.js";
import { perUser } from "../rateLimit.js";

export const whatsappRouter = Router({ mergeParams: true });

const owner = requirePermission("connection:manage");

whatsappRouter.get("/", async (req, res) => {
  const { businessId } = ctx(req);
  const conn = await prisma.whatsAppConnection.findUnique({ where: { businessId } });
  const qr = conn?.status === "WAITING_QR" ? await redisConnection().get(qrKey(businessId)) : null;
  res.json({
    status: conn?.status ?? "DISCONNECTED",
    phone: conn?.phone ?? null,
    connectedAt: conn?.connectedAt ?? null,
    lastError: conn?.lastError ?? null,
    /** PNG data URL to scan in WhatsApp > Linked devices; refreshes about every 20 seconds. */
    qr,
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

for (const action of ["connect", "disconnect", "reconnect"] as const) {
  whatsappRouter.post(`/${action}`, owner, connectionLimit, async (req, res) => {
    const { businessId, userId } = ctx(req);
    await connectionQueue().add(action, { businessId, action }, { attempts: 1 });
    await prisma.auditLog.create({ data: { businessId, actorId: userId, action: `whatsapp.${action}` } });
    res.status(202).json({ accepted: true });
  });
}
