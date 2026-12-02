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

const manager = new ConnectionManager((businessId, msg) => {
  handleInbound(businessId, msg).catch((err) =>
    logger.error({ businessId, eventId: msg.providerMessageId, err: String(err) }, "storing message failed"),
  );
});

const connection = redisConnection();
const prefix = env().QUEUE_PREFIX;

const workers = [
  new Worker<ProcessJob>(QUEUES.process, (job) => processConversation(job.data, (id) => manager.get(id)), { connection, prefix, concurrency: 10 }),
  new Worker<OutboundJob>(
    QUEUES.outbound,
    async (job) => {
      await deliverStoredMessage(manager.get(job.data.businessId), job.data.businessId, job.data.messageId, {
        typing: false,
      });
    },
    { connection, prefix, concurrency: 10 },
  ),
  new Worker<ConnectionJob>(
    QUEUES.connection,
    async (job) => {
      const { businessId, action } = job.data;
      if (action === "connect") await manager.connect(businessId);
      else if (action === "reconnect") await manager.reconnect(businessId);
      else await manager.disconnect(businessId);
    },
    { connection, prefix, concurrency: 1 },
  ),
  new Worker(QUEUES.maintenance, async () => void (await runRetention()), { connection, prefix, concurrency: 1 }),
];

// Retention runs daily at 03:00 server time.
await maintenanceQueue().upsertJobScheduler("daily-retention", { pattern: "0 3 * * *" }, { name: "retention", data: { task: "retention" } });

for (const w of workers) {
  w.on("failed", (job, err) => logger.error({ queue: w.name, jobId: job?.id, err: err.message }, "job failed"));
}

const restored = await manager.restoreAll();
logger.info({ restored }, "worker started");

async function shutdown() {
  logger.info("worker shutting down");
  await Promise.allSettled(workers.map((w) => w.close()));
  await prisma.$disconnect();
  process.exit(0);
}
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
