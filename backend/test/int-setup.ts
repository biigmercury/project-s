// Runs in each integration test worker: replace Redis-backed modules with fakes.
import { vi } from "vitest";
import { events, jobs, mails, redisStore } from "./fakes.js";

vi.mock("../src/queue/index.js", () => {
  const q = (queue: string) => () => ({
    add: async (name: string, data: unknown, opts: unknown) => {
      jobs.push({ queue, name, data, opts });
      return { id: String(jobs.length) };
    },
    upsertJobScheduler: async () => {},
  });
  const redis = {
    get: async (k: string) => redisStore.get(k) ?? null,
    set: async (k: string, v: string) => void redisStore.set(k, v),
    del: async (k: string) => void redisStore.delete(k),
    publish: async () => 0,
    on: () => {},
    duplicate: () => redis,
    psubscribe: async () => {},
  };
  return {
    QUEUES: { process: "inbound-process", outbound: "outbound-send", connection: "connection-commands", maintenance: "maintenance" },
    redisConnection: () => redis,
    processQueue: q("inbound-process"),
    outboundQueue: q("outbound-send"),
    connectionQueue: q("connection-commands"),
    maintenanceQueue: q("maintenance"),
    qrKey: (id: string) => `wa:qr:${id}`,
    pairKey: (id: string) => `wa:pair:${id}`,
  };
});

vi.mock("../src/realtime/events.js", () => ({
  channelFor: (id: string) => `biz-events:${id}`,
  CHANNEL_PATTERN: "biz-events:*",
  publish: (businessId: string, event: unknown) => void events.push({ businessId, event }),
}));

vi.mock("../src/lib/mailer.js", () => ({
  sendMail: async (mail: { to: string; subject: string; text: string }) => void mails.push(mail),
}));
