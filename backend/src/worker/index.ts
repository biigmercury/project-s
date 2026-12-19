// Worker process: WhatsApp connections, inbound processing, and outbound sending.
import { Worker } from "bullmq";
import { env } from "../config/env.js";
import { prisma } from "../db/prisma.js";
import { logger } from "../lib/logger.js";
import {
  maintenanceQueue,
  QUEUES,
  redisConnection,
  type ConnectionJob,
  type OutboundJob,
  type ProcessJob,
} from "../queue/index.js";
import { ConnectionManager } from "./connections.js";
import { handleInbound } from "./inbound.js";
import { processConversation } from "./process.js";
import { runRetention } from "./retention.js";
import { deliverStoredMessage } from "./send.js";
import { runDueScheduled } from "../scheduling/dispatcher.js";
import { finishIdleSyncs } from "../sync/history.js";
import { runBroadcasts, TICK_SECONDS } from "../scheduling/broadcasts.js";

const manager = new ConnectionManager((businessId, msg) => {
  handleInbound(businessId, msg).catch((err) =>
    logger.error({ businessId, eventId: msg.providerMessageId, err: String(err) }, "storing message failed"),
  );
});

const connection = redisConnection();
const prefix = env().QUEUE_PREFIX;

// Idle workers poll Redis; the defaults (every 5s, stalled check every 30s) add up
// to ~80k commands a day, which exhausts Upstash's free 500k/month in a week.
// A new job wakes a waiting worker at once, so a long idle wait adds no latency.
const idle = { drainDelay: 300, stalledInterval: 5 * 60_000 };

const workers = [
  new Worker<ProcessJob>(QUEUES.process, (job) => processConversation(job.data, (id) => manager.get(id)), { connection, prefix, concurrency: 10, ...idle }),
  new Worker<OutboundJob>(
    QUEUES.outbound,
    async (job) => {
      await deliverStoredMessage(manager.get(job.data.businessId), job.data.businessId, job.data.messageId, {
        typing: false,
      });
    },
    { connection, prefix, concurrency: 10, ...idle },
  ),
  new Worker<ConnectionJob>(
    QUEUES.connection,
    async (job) => {
      const { businessId, action, phone } = job.data;
      if (action === "connect") await manager.connect(businessId);
      else if (action === "pair" && phone) await manager.pair(businessId, phone);
      else if (action === "relink") await manager.relinkForHistory(businessId);
      else if (action === "reconnect") await manager.reconnect(businessId);
      else await manager.disconnect(businessId);
    },
    { connection, prefix, concurrency: 1, ...idle },
  ),
];

// Retention runs in-process: shortly after start, then once a day. (A BullMQ job
// scheduler kept its worker polling Redis every 10 seconds.) Retention is
// idempotent, so running again after a restart is harmless.
await maintenanceQueue()
  .removeJobScheduler("daily-retention")
  .catch(() => {});
const retention = () => runRetention().catch((err) => logger.error({ err: String(err) }, "retention failed"));
const retentionStart = setTimeout(retention, 60_000);
const retentionDaily = setInterval(retention, 24 * 60 * 60_000);

// Scheduled follow-ups: check for due ones every minute (kept in Postgres, so Redis isn't touched).
const scheduledTick = setInterval(() => {
  runDueScheduled((id) => manager.get(id)).catch((err) => logger.error({ err: String(err) }, "scheduled run failed"));
}, 60_000);

const syncTick = setInterval(() => {
  finishIdleSyncs().catch((err) => logger.error({ err: String(err) }, "sync check failed"));
}, 30_000);

const broadcastTick = setInterval(() => {
  runBroadcasts((id) => manager.get(id)).catch((err) => logger.error({ err: String(err) }, "broadcast run failed"));
}, TICK_SECONDS * 1000);

for (const w of workers) {
  w.on("failed", (job, err) => logger.error({ queue: w.name, jobId: job?.id, err: err.message }, "job failed"));
  // Without a listener, a Redis error (e.g. a quota or connection failure) would
  // crash the whole process, API included.
  w.on("error", (err) => logger.error({ queue: w.name, err: err.message }, "worker error"));
}

const restored = await manager.restoreAll();
logger.info({ restored }, "worker started");

async function shutdown() {
  logger.info("worker shutting down");
  clearTimeout(retentionStart);
  clearInterval(retentionDaily);
  clearInterval(scheduledTick);
  clearInterval(broadcastTick);
  clearInterval(syncTick);
  await Promise.allSettled(workers.map((w) => w.close()));
  await prisma.$disconnect();
  process.exit(0);
}
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
