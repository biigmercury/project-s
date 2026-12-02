import { defineConfig, devices } from "@playwright/test";

// Its own port, so it never collides with `npm run dev` on 3000.
const PORT = Number(process.env.E2E_PORT ?? 3100);
const baseURL = `http://localhost:${PORT}`;

/**
 * E2E tests run against a production build in mock mode (NEXT_PUBLIC_API_MODE=mock):
 * the dev server compiles routes on demand and is too slow for stable timings.
 * Locally they use the installed Microsoft Edge, so no browser download is
 * needed; on CI run `npx playwright install chromium` first.
 */
export default defineConfig({
  testDir: "./e2e",
  // One browser at a time: parallel Edge instances stalled clicks on slower machines,
  // and the suite is small.
  workers: 1,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 2 : 0,
  reporter: process.env.CI ? "github" : "list",
  timeout: 60_000,
  expect: { timeout: 15_000 },
  use: {
    baseURL,
    trace: "on-first-retry",
  },
  projects: [
    {
      name: "desktop",
      use: { ...devices["Desktop Chrome"], channel: process.env.CI ? undefined : "msedge" },
    },
  ],
  webServer: {
    command: `npm run build && npx next start -p ${PORT}`,
    url: baseURL,
    reuseExistingServer: !process.env.CI,
    timeout: 600_000,
    env: { NEXT_PUBLIC_API_MODE: "mock" },
  },
});
