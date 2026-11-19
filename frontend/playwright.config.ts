import { defineConfig, devices } from "@playwright/test";

// Run through scripts/test-web-e2e.sh (`make test-web-e2e`), which starts a
// disposable database and the real API and passes its origin here.
const baseURL = process.env.VADE_WEB_E2E_URL ?? "http://localhost:18081";

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false,
  workers: 1,
  forbidOnly: Boolean(process.env.CI),
  reporter: process.env.CI ? "line" : "list",
  timeout: 30_000,
  use: {
    baseURL,
    trace: "retain-on-failure",
    launchOptions: { executablePath: process.env.CHROME_BIN || "/usr/bin/google-chrome-stable" },
  },
  outputDir: "./.playwright/results",
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    { name: "mobile", use: { ...devices["Pixel 7"], browserName: "chromium" } },
  ],
});
