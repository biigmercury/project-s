import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    exclude: ["**/node_modules/**", "**/dist/**", "**/*.int.test.ts"],
    // Dummy values so modules load; unit tests never reach a real database or Redis.
    env: {
      DATABASE_URL: "postgresql://test:test@127.0.0.1:1/test",
      REDIS_URL: "redis://127.0.0.1:1",
      JWT_SECRET: "test-secret-test-secret-test-secret-123",
      ENCRYPTION_KEY: "0".repeat(64),
      NODE_ENV: "test",
    },
  },
});
