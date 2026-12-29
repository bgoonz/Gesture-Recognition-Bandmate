// Runs the server on this computer with stand-ins for GitHub and OpenRouter: npm run dev.
// What is saved stays in .wrangler/ in this folder.
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { fakeSettings, startStandIns } from "./standIns.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const port = Number(process.env.BANDMATE_SERVER_PORT ?? 8787);
const appPort = process.env.BANDMATE_PORT ?? 5174;

const standIns = await startStandIns(Number(process.env.BANDMATE_STAND_INS_PORT ?? 8788));
const { vars, secrets } = fakeSettings(standIns.url, [`http://127.0.0.1:${appPort}`]);
const wrangler = join(dirname(createRequire(import.meta.url).resolve("wrangler/package.json")), "bin/wrangler.js");
const settings = Object.entries({ ...vars, ...secrets }).flatMap(([name, value]) => ["--var", `${name}:${value}`]);
const store = process.env.BANDMATE_SERVER_STORE ? ["--persist-to", process.env.BANDMATE_SERVER_STORE] : [];

const child = spawn(process.execPath, [wrangler, "dev", "--ip", "127.0.0.1", "--port", String(port), "--show-interactive-dev-session=false", ...store, ...settings], {
  cwd: root,
  stdio: ["ignore", "inherit", "inherit"],
  env: { ...process.env, WRANGLER_SEND_METRICS: "false" },
});
const stop = () => child.kill();
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
child.on("exit", (code) => process.exit(code ?? 0));
console.log(`Bandmate's server will be at http://127.0.0.1:${port}, with stand-ins for GitHub and OpenRouter. In app/, run: npm run dev:accounts`);
