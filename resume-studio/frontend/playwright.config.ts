import { defineConfig } from "@playwright/test";

/**
 * Accessibility suite. Servers are started by the caller (dev or CI):
 * backend on :8102 (DATABASE_URL set by the environment), frontend on the
 * BASE_URL origin (default :3001). Nothing here invents URLs — both ends
 * are the repo's own documented dev topology.
 */
export default defineConfig({
  testDir: "./tests",
  testMatch: "a11y.spec.ts",
  timeout: 90_000,
  expect: { timeout: 15_000 },
  retries: process.env.CI ? 1 : 0,
  use: {
    baseURL: process.env.BASE_URL ?? "http://localhost:3001",
    trace: "retain-on-failure",
  },
  projects: [{ name: "chromium", use: { browserName: "chromium" } }],
});
