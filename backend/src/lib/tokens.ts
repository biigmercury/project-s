import { createHash, randomBytes, randomInt, timingSafeEqual } from "node:crypto";

export const sha256 = (value: string) => createHash("sha256").update(value).digest("hex");

/** A URL-safe random token and its hash; only the hash is stored. */
export function newToken() {
  const token = randomBytes(32).toString("base64url");
  return { token, hash: sha256(token) };
}

/** A 6-digit code and its hash. */
export function newCode() {
  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  return { code, hash: sha256(code) };
}

export function safeEqual(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}
