import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { defineConfig } from "@playwright/test";

// The app and the server together, in the browser, on ports of their own. GitHub and OpenRouter are stand-ins.
const port = Number(process.env.BANDMATE_PORT ?? 5184);
const [server, standIns] = [port + 1, port + 2];
export const APP = `http://127.0.0.1:${port}`;

export default defineConfig({
  testDir: "e2e",
  workers: 1,
  timeout: 60_000,
  reporter: "list",
  use: {
    baseURL: APP,
    launchOptions: { args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"] },
    permissions: ["camera"],
  },
  webServer: [
    {
      command: "npm run dev",
      port: server,
      env: { BANDMATE_PORT: String(port), BANDMATE_SERVER_PORT: String(server), BANDMATE_STAND_INS_PORT: String(standIns), BANDMATE_SERVER_STORE: mkdtempSync(join(tmpdir(), "bandmate-")) },
    },
    { command: "npm run dev:accounts", cwd: "../app", url: APP, timeout: 120_000, env: { BANDMATE_PORT: String(port), VITE_BANDMATE_SERVER: `http://127.0.0.1:${server}` } },
  ],
});
