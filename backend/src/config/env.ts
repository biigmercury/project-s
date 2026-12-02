import "dotenv/config";
import { z } from "zod";

const schema = z.object({
  DATABASE_URL: z.string().min(1),
  DATABASE_POOL_MAX: z.coerce.number().int().min(1).optional(),
  REDIS_URL: z.string().min(1),
  JWT_SECRET: z.string().min(32, "JWT_SECRET must be at least 32 characters"),
  ENCRYPTION_KEY: z.string().regex(/^[0-9a-f]{64}$/i, "ENCRYPTION_KEY must be 64 hex characters"),
  API_PORT: z.coerce.number().default(4000),
  // Proxies in front of the API: 1 = Render only; 2 = Vercel rewrite + Render.
  // Redis key prefix for the job queues, so environments sharing one Redis never take each other's jobs.
  QUEUE_PREFIX: z.string().min(1).default("bull"),
  TRUST_PROXY_HOPS: z.coerce.number().int().min(0).default(1),
  CORS_ORIGIN: z.string().default("http://localhost:3000"),
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
});

export type Env = z.infer<typeof schema>;

let cached: Env | null = null;
export function env(): Env {
  if (!cached) cached = schema.parse(process.env);
  return cached;
}
