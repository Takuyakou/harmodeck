import { availableParallelism } from "node:os";
import { defineConfig, devices } from "@playwright/test";
import { shouldReusePlaywrightWebServer } from "./scripts/playwright-web-server.js";

const port = Number(process.env.LOOP_VAULT_PLAYWRIGHT_PORT ?? 4174);
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error("LOOP_VAULT_PLAYWRIGHT_PORT must be a valid TCP port");
}
const baseURL = `http://127.0.0.1:${port}`;
// V431s E-1: video and trace are retained only when a failure may need them. A local FULL run otherwise pays for
// WebM encoding and DOM snapshots on every passing test; re-run a failed spec with LV_PW_DEBUG_ARTIFACTS=1.
const debugArtifacts = Boolean(process.env.CI || process.env.LV_PW_DEBUG_ARTIFACTS === "1");

export default defineConfig({
  testDir: "./e2e",
  // V432-R: stops the run when the server is not serving the fixture build of this commit (a reused preview).
  globalSetup: "./e2e/global-setup.mjs",
  fullyParallel: false,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  // Measured on 24 logical CPUs; retain two on smaller desktops, cap at six.
  workers: process.env.CI ? 1 : Math.min(6, Math.max(2, Math.floor(availableParallelism() / 4))),
  timeout: 30_000,
  expect: {
    timeout: 5_000,
    toHaveScreenshot: {
      animations: "disabled",
      maxDiffPixelRatio: 0.002,
    },
  },
  reporter: [
    ["list"],
    ["html", { outputFolder: "playwright-report", open: "never" }],
  ],
  outputDir: "test-results",
  use: {
    ...devices["Desktop Chrome"],
    launchOptions: {
      args: ["--disable-audio-output"],
    },
    baseURL,
    colorScheme: "dark",
    locale: "ja-JP",
    timezoneId: "Asia/Tokyo",
    trace: debugArtifacts ? "retain-on-failure" : "off",
    screenshot: "only-on-failure",
    video: debugArtifacts ? "retain-on-failure" : "off",
  },
  projects: [
    {
      name: "chromium-desktop",
      testIgnore: [
        "**/keyboard.spec.ts",
        "**/responsive.spec.ts",
        "**/reduced-motion.spec.ts",
      ],
      use: { viewport: { width: 1280, height: 720 } },
    },
    {
      name: "chromium-keyboard",
      testMatch: "**/keyboard.spec.ts",
      use: { viewport: { width: 1280, height: 720 } },
    },
    {
      name: "chromium-narrow",
      testMatch: "**/responsive.spec.ts",
      use: { viewport: { width: 1024, height: 720 } },
    },
    {
      name: "chromium-reduced-motion",
      testMatch: "**/reduced-motion.spec.ts",
      use: {
        viewport: { width: 1280, height: 720 },
        contextOptions: { reducedMotion: "reduce" },
      },
    },
  ],
  webServer: {
    command: `npm run preview -- --host 127.0.0.1 --port ${port} --strictPort`,
    url: baseURL,
    reuseExistingServer: shouldReusePlaywrightWebServer(),
    timeout: 30_000,
  },
});
