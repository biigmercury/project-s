import { defineConfig } from "vitest/config";

const url = process.env.TEST_DATABASE_URL ?? "postgresql://postgres:postgres@127.0.0.1:54329/postgres?sslmode=disable";

export default defineConfig({
  test: {
    include: ["src/**/*.int.test.ts"],
    globalSetup: ["./test/global-setup.ts"],
    setupFiles: ["./test/int-setup.ts"],
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 60_000,
    env: {
      DATABASE_URL: url,
      DATABASE_POOL_MAX: "1",
      REDIS_URL: "redis://127.0.0.1:1",
      JWT_SECRET: "test-secret-test-secret-test-secret-123",
      ENCRYPTION_KEY: "0".repeat(64),
      NODE_ENV: "test",
      SEND_MIN_GAP_MS: "0",
      SEND_RETRY_BASE_MS: "1",
      SEND_TYPING_DELAY: "off",
    },
  },
});
