import { defineConfig } from "@playwright/test";

// Smoke test against the dev server (127.0.0.1:5174, started here if it isn't already running).
// With BANDMATE_PORT set it always starts its own server on that port, so it can't end up testing
// another folder's code.
// Chromium gets a fake webcam so camera code paths never need real hardware or a permission prompt.
const url = `http://127.0.0.1:${process.env.BANDMATE_PORT ?? 5174}`;

export default defineConfig({
  testDir: "e2e",
  fullyParallel: false,
  workers: 1,
  // Starting the camera model and sound takes up to a minute on a busy laptop; the default limit is 30 s.
  timeout: 120_000,
  reporter: "list",
  use: {
    baseURL: url,
    launchOptions: { args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"] },
    permissions: ["camera"],
    // Tests start in the whole app. first-run.spec.ts is the one that starts as a new player does.
    storageState: { cookies: [], origins: [{ origin: url, localStorage: [{ name: "bandmate.firstRun.v1", value: "true" }] }] },
  },
  webServer: { command: "npm run dev", url, reuseExistingServer: !process.env.BANDMATE_PORT, timeout: 120_000 },
});
