// One messaging connection per business, owned by the worker process.
import { prisma } from "../db/prisma.js";
import { createBaileysConnection } from "../messaging/baileys/connection.js";
import type { ConnectionStatus, HistoryChat, InboundMessage, MessagingConnection } from "../messaging/types.js";
import { finishSync, ingestHistory } from "../sync/history.js";
import { logger } from "../lib/logger.js";
import { pairKey, qrKey, redisConnection } from "../queue/index.js";
import { publish } from "../realtime/events.js";

const QR_TTL_SECONDS = 60;
// A link code stays valid in WhatsApp for about two minutes.
const PAIR_TTL_SECONDS = 120;

export class ConnectionManager {
  private connections = new Map<string, MessagingConnection>();

  constructor(private onMessage: (businessId: string, msg: InboundMessage) => void) {}

  get(businessId: string): MessagingConnection | undefined {
    return this.connections.get(businessId);
  }

  private async ensure(businessId: string): Promise<MessagingConnection> {
    const existing = this.connections.get(businessId);
    if (existing) return existing;

    const row = await prisma.whatsAppConnection.upsert({
      where: { businessId },
      create: { businessId },
      update: {},
    });

    // A chat sync in progress asks WhatsApp for full history when the phone links.
    const syncing = (await prisma.chatSync.findUnique({ where: { businessId }, select: { status: true } }))?.status === "SYNCING";

    const conn = createBaileysConnection(row.id, {
      onQr: (dataUrl) => {
        redisConnection()
          .set(qrKey(businessId), dataUrl, "EX", QR_TTL_SECONDS)
          .then(() => publish(businessId, { type: "connection.updated" }))
          .catch(() => {});
      },
      onPairingCode: (code) => {
        redisConnection()
          .set(pairKey(businessId), code, "EX", PAIR_TTL_SECONDS)
          .then(() => publish(businessId, { type: "connection.updated" }))
          .catch(() => {});
      },
      onStatus: (status) => this.saveStatus(businessId, status),
      onMessage: (msg) => this.onMessage(businessId, msg),
      onHistory: (chats: HistoryChat[], done: boolean) => {
        ingestHistory(businessId, chats)
          .then(() => (done ? finishSync(businessId) : undefined))
          .catch((err) => logger.error({ businessId, err: String(err) }, "chat sync failed"));
      },
    }, { syncFullHistory: syncing });
    this.connections.set(businessId, conn);
    return conn;
  }

  private async saveStatus(businessId: string, status: ConnectionStatus) {
    if (status.state !== "WAITING_QR") await redisConnection().del(qrKey(businessId), pairKey(businessId)).catch(() => {});
    await prisma.whatsAppConnection
      .update({
        where: { businessId },
        data: {
          status: status.state,
          phone: status.phone,
          lastError: status.error ?? null,
          ...(status.state === "CONNECTED" ? { connectedAt: new Date() } : {}),
        },
      })
      .catch((err) => logger.error({ businessId, err: String(err) }, "saving connection status failed"));
    // A sync waiting for the new scan starts its idle clock once the phone links.
    if (status.state === "CONNECTED") {
      await prisma.chatSync.updateMany({ where: { businessId, status: "SYNCING" }, data: { status: "SYNCING" } }).catch(() => {});
    }
    logger.info({ businessId, state: status.state, error: status.error }, "whatsapp connection status");
    publish(businessId, { type: "connection.updated" });
  }

  async connect(businessId: string) {
    await (await this.ensure(businessId)).connect();
  }

  /** Link by phone number: show a code to type into WhatsApp instead of a QR to scan. */
  async pair(businessId: string, phone: string) {
    await redisConnection().del(pairKey(businessId)).catch(() => {});
    await (await this.ensure(businessId)).pair(phone);
  }

  async reconnect(businessId: string) {
    await (await this.ensure(businessId)).reconnect();
  }

  async disconnect(businessId: string) {
    const conn = this.connections.get(businessId);
    if (conn) {
      await conn.disconnect();
      this.connections.delete(businessId);
    } else {
      // Nothing running here, but make sure the saved session is gone.
      await prisma.whatsAppAuthKey.deleteMany({ where: { connection: { businessId } } });
      await this.saveStatus(businessId, { state: "DISCONNECTED", phone: null });
    }
  }

  /** Unlink and show a fresh QR, so WhatsApp sends the chat history when the phone links again. */
  async relinkForHistory(businessId: string) {
    await this.disconnect(businessId);
    await this.connect(businessId);
  }

  /** Reconnect every business that has a saved session. */
  async restoreAll() {
    const rows = await prisma.whatsAppConnection.findMany({
      where: { authKeys: { some: { key: "creds" } } },
      select: { businessId: true },
    });
    for (const { businessId } of rows) {
      this.connect(businessId).catch((err) => logger.error({ businessId, err: String(err) }, "restoring connection failed"));
    }
    return rows.length;
  }
}
