import { defineConfig } from "@playwright/test";

process.loadEnvFile(".env");
const baseURL = process.env.NEXT_PUBLIC_APP_URL;
if (!["localhost", "127.0.0.1"].includes(new URL(baseURL).hostname) ||
    !["localhost", "127.0.0.1"].includes(process.env.MAIL_HOST)) {
  throw new Error("Run the end-to-end suite on a local installation with a capture-only SMTP inbox.");
}
export default defineConfig({
  testDir: "./tests/browser",
  timeout: 90000,
  workers: 1,
  use: {
    baseURL, channel: process.env.E2E_BROWSER_CHANNEL || undefined,
    reducedMotion: "reduce",
    extraHTTPHeaders: { Origin: new URL(baseURL).origin },
  },
  webServer: { command: `npm run start -- -p ${new URL(baseURL).port || 3000}`, url: baseURL, reuseExistingServer: true, timeout: 120000 },
});
