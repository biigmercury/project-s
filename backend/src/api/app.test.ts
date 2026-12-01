import jwt from "jsonwebtoken";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "./app.js";

const app = createApp();

describe("API basics (no database needed)", () => {
  it("health check", async () => {
    await request(app).get("/health").expect(200, { ok: true });
  });

  it("unknown routes return a JSON 404", async () => {
    const res = await request(app).get("/nope").expect(404);
    expect(res.body.error.code).toBe("not_found");
  });

  it("business routes require sign-in", async () => {
    const res = await request(app).get("/businesses/b1/conversations").expect(401);
    expect(res.body.error.code).toBe("unauthenticated");
  });

  it("rejects a forged session cookie", async () => {
    const forged = jwt.sign({ sub: "u1" }, "not-the-real-secret-not-the-real-secret");
    await request(app).get("/auth/me").set("Cookie", `sb_session=${forged}`).expect(401);
  });

  it("validates the login body", async () => {
    const res = await request(app).post("/auth/login").send({ email: "not-an-email", password: "" }).expect(400);
    expect(res.body.error.code).toBe("validation_error");
  });

  it("rejects malformed JSON", async () => {
    await request(app).post("/auth/login").set("Content-Type", "application/json").send("{bad").expect(400);
  });

  it("allows the frontend origin with credentials", async () => {
    const res = await request(app).get("/health").set("Origin", "http://localhost:3000");
    expect(res.headers["access-control-allow-origin"]).toBe("http://localhost:3000");
    expect(res.headers["access-control-allow-credentials"]).toBe("true");
  });
});
