import { defineConfig } from "@playwright/test";
const target = process.env.PLAYWRIGHT_BASE_URL;
export default defineConfig({
  testDir: "tests",
  workers: 1,
  timeout: 120000,
  outputDir: "test-results",
  use: { channel: "chrome", baseURL: target ?? "http://127.0.0.1:5173" },
  webServer: target ? undefined : {
    command: "npm run dev",
    url: "http://127.0.0.1:5173",
    reuseExistingServer: true,
  },
});
