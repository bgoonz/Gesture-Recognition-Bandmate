import { defineConfig } from "@playwright/test";

// Smoke test against the dev server (127.0.0.1:5174, started here if it isn't already running).
// Chromium gets a fake webcam so camera code paths never need real hardware or a permission prompt.
export default defineConfig({
  testDir: "e2e",
  fullyParallel: false,
  workers: 1,
  // Starting the camera model and sound takes up to a minute on a busy laptop; the default limit is 30 s.
  timeout: 120_000,
  reporter: "list",
  use: {
    baseURL: "http://127.0.0.1:5174",
    launchOptions: { args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"] },
    permissions: ["camera"],
  },
  webServer: { command: "npm run dev", url: "http://127.0.0.1:5174", reuseExistingServer: true, timeout: 120_000 },
});
