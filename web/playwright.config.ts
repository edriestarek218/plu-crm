import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "./e2e",
  workers: 1,
  globalSetup: "./e2e/global-setup.mjs",
  use: {
    channel: process.env.PLU_BROWSER_CHANNEL || undefined,
    baseURL: "http://127.0.0.1:3100",
    trace: "retain-on-failure",
  },
  webServer: {
    command: "npm run start -- --hostname 127.0.0.1 --port 3100",
    url: "http://127.0.0.1:3100",
    reuseExistingServer: false,
    timeout: 120_000,
    env: {
      ...process.env,
      AUTH_COOKIE_SECURE: "false",
      PLU_ALLOW_DEV_SECRETS: "true",
      APP_DATABASE_URL: "postgresql://plu_app:plu-app-dev-password@localhost:5433/plu_e2e",
      DATABASE_URL: "postgresql://plu:plu-dev-password@localhost:5433/plu_e2e",
    },
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
});
