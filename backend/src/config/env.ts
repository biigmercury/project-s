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
  // Where the dashboard lives (links in emails, Google sign-in redirect) and where this API is reached by the browser.
  FRONTEND_URL: z.string().default("http://localhost:3000"),
  // Email (Resend). Without a key, codes and links are only written to the log outside production.
  // "off" skips the emailed sign-up code: the account is created and signed in at once. Only for
  // the period before email is set up; turn it back on ("on") as soon as RESEND_API_KEY is in place.
  EMAIL_VERIFICATION: z.enum(["on", "off"]).default("on"),
  // "on" asks for an emailed 6-digit code on every sign-in, after the password is right. Needs email set up.
  LOGIN_CODE: z.enum(["on", "off"]).default("off"),
  RESEND_API_KEY: z.string().optional(),
  EMAIL_FROM: z.string().default("Skillboost <no-reply@skillboost.local>"),
  // Google sign-in. GOOGLE_REDIRECT_URI is the API's /auth/google/callback as the browser sees it.
  GOOGLE_CLIENT_ID: z.string().optional(),
  GOOGLE_CLIENT_SECRET: z.string().optional(),
  GOOGLE_REDIRECT_URI: z.string().optional(),
  // Web Push (generate with `npx web-push generate-vapid-keys`).
  VAPID_PUBLIC_KEY: z.string().optional(),
  VAPID_PRIVATE_KEY: z.string().optional(),
  VAPID_SUBJECT: z.string().default("mailto:admin@skillboost.local"),
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
});

export type Env = z.infer<typeof schema>;

let cached: Env | null = null;
export function env(): Env {
  if (!cached) cached = schema.parse(process.env);
  return cached;
}
