// GET /businesses/:businessId/events — Server-Sent Events stream of change notices.
// One Redis pattern subscription per API process, fanned out to connected dashboards.
//
// Frontend:  const es = new EventSource(`${API}/businesses/${id}/events`, { withCredentials: true });
//            es.addEventListener("change", (e) => { const evt = JSON.parse(e.data); /* refetch */ });
import type { RequestHandler, Response } from "express";
import type { Redis } from "ioredis";
import { logger } from "../lib/logger.js";
import { redisConnection } from "../queue/index.js";
import { CHANNEL_PATTERN } from "../realtime/events.js";
import { ctx } from "./http.js";

const HEARTBEAT_MS = 25_000;
const clients = new Map<string, Set<Response>>();
let subscriber: Redis | null = null;

function ensureSubscriber() {
  if (subscriber) return;
  subscriber = redisConnection().duplicate();
  subscriber.on("error", (err) => logger.warn({ err: err.message }, "realtime subscriber error"));
  subscriber.psubscribe(CHANNEL_PATTERN).catch((err) => logger.error({ err: String(err) }, "realtime subscribe failed"));
  subscriber.on("pmessage", (_pattern, channel, payload) => {
    const businessId = channel.slice(channel.indexOf(":") + 1);
    for (const res of clients.get(businessId) ?? []) res.write(`event: change\ndata: ${payload}\n\n`);
  });
}

export const eventsHandler: RequestHandler = (req, res) => {
  const { businessId } = ctx(req);
  ensureSubscriber();

  res.writeHead(200, {
    "Content-Type": "text/event-stream",
    "Cache-Control": "no-cache, no-transform",
    Connection: "keep-alive",
    "X-Accel-Buffering": "no",
  });
  res.write(`retry: 3000\nevent: ready\ndata: {}\n\n`);

  const set = clients.get(businessId) ?? new Set<Response>();
  set.add(res);
  clients.set(businessId, set);

  const heartbeat = setInterval(() => res.write(`: ping\n\n`), HEARTBEAT_MS);
  req.on("close", () => {
    clearInterval(heartbeat);
    set.delete(res);
    if (set.size === 0) clients.delete(businessId);
  });
};
