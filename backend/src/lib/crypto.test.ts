import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { decrypt, encrypt } from "./crypto.js";

const key = randomBytes(32).toString("hex");

describe("crypto", () => {
  it("round-trips", () => {
    expect(decrypt(encrypt('{"a":1}', key), key)).toBe('{"a":1}');
  });
  it("uses a fresh IV each time", () => {
    expect(encrypt("x", key)).not.toBe(encrypt("x", key));
  });
  it("rejects tampered data", () => {
    const c = Buffer.from(encrypt("secret", key), "base64");
    c[c.length - 1] ^= 1;
    expect(() => decrypt(c.toString("base64"), key)).toThrow();
  });
  it("rejects the wrong key", () => {
    expect(() => decrypt(encrypt("secret", key), randomBytes(32).toString("hex"))).toThrow();
  });
});
