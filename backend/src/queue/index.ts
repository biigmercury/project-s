// Queues shared by the API and the worker. The WhatsApp sockets live only in the
// worker, so the API asks the worker to do anything that touches WhatsApp.
import { Queue } from "bullmq";
import { Redis } from "ioredis";
import { env } from "../config/env.js";
import { logger } from "../lib/logger.js";

export const QUEUES = {
  /** Debounced matching for a conversation after an inbound message. */
  process: "inbound-process",
  /** Send a stored outbound message (manual replies from the dashboard). */
  outbound: "outbound-send",
  /** Connect / disconnect / reconnect a business's WhatsApp. */
  connection: "connection-commands",
  /** Scheduled housekeeping (data retention). */
  maintenance: "maintenance",
} as const;

export interface ProcessJob {
  businessId: string;
  conversationId: string;
  /** The inbound message that scheduled this job; only the latest one runs. */
  messageId: string;
}

export interface OutboundJob {
  businessId: string;
  messageId: string;
}

export interface ConnectionJob {
  businessId: string;
  action: "connect" | "disconnect" | "reconnect" | "relink" | "pair";
  /** Digits only, with country code. Only for "pair". */
  phone?: string;
}

let redis: Redis | null = null;
export function redisConnection(): Redis {
  // BullMQ requires maxRetriesPerRequest: null on blocking connections.
  if (!redis) {
    redis = new Redis(env().REDIS_URL, { maxRetriesPerRequest: null });
    redis.on("error", (err) => logger.warn({ err: err.message }, "redis error"));
  }
  return redis;
}

const cache = new Map<string, Queue>();
function queue<T>(name: string): Queue<T> {
  if (!cache.has(name)) {
    cache.set(
      name,
      new Queue(name, {
        connection: redisConnection(),
        prefix: env().QUEUE_PREFIX,
        defaultJobOptions: { removeOnComplete: 1000, removeOnFail: 5000 },
      }),
    );
  }
  return cache.get(name) as Queue<T>;
}

export const processQueue = () => queue<ProcessJob>(QUEUES.process);
export const outboundQueue = () => queue<OutboundJob>(QUEUES.outbound);
export const connectionQueue = () => queue<ConnectionJob>(QUEUES.connection);
export const maintenanceQueue = () => queue<{ task: "retention" }>(QUEUES.maintenance);

// Latest QR code for a business, written by the worker and read by the API.
export const qrKey = (businessId: string) => `wa:qr:${businessId}`;
// Latest link-by-number code for a business, written by the worker and read by the API.
export const pairKey = (businessId: string) => `wa:pair:${businessId}`;
