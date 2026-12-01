// In-memory sliding-window rate limiter (single API process). Swap for Redis if the API is scaled out.
import type { Request, RequestHandler } from "express";
import { HttpError } from "./http.js";

interface Options {
  windowMs: number;
  max: number;
  key: (req: Request) => string;
  message?: string;
}

const hits = new Map<string, number[]>();

// Periodically drop empty buckets so the map doesn't grow forever.
setInterval(() => {
  const now = Date.now();
  for (const [k, list] of hits) if (!list.length || now - list[list.length - 1] > 3_600_000) hits.delete(k);
}, 600_000).unref();

export function rateLimit({ windowMs, max, key, message }: Options): RequestHandler {
  return (req, res, next) => {
    const k = key(req);
    const now = Date.now();
    const recent = (hits.get(k) ?? []).filter((t) => now - t < windowMs);
    if (recent.length >= max) {
      const retryAfter = Math.ceil((recent[0] + windowMs - now) / 1000);
      res.setHeader("Retry-After", String(retryAfter));
      throw new HttpError(429, message ?? "Too many requests. Please slow down.", "rate_limited");
    }
    recent.push(now);
    hits.set(k, recent);
    next();
  };
}

/** Per-user limit for routes behind requireAuth. */
export const perUser = (name: string, windowMs: number, max: number, message?: string) =>
  rateLimit({ windowMs, max, key: (req) => `${name}:${req.auth?.userId ?? req.ip}`, message });
