// The full test suite, as the train runs it.
import { spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, writeFileSync, writeSync } from "node:fs";
import { createServer } from "node:net";
import { constants, setPriority } from "node:os";
import { join } from "node:path";
import { MAIN, checkoutTrain, gitOk, short } from "./repo.mjs";

const MINUTE = 60_000;

// Checks in a stage run side by side. The browser tests go last, on their own: they are
// sensitive to timing, and there is no point starting them if something quicker failed. For the same
// reason they get normal priority, while everything else gives way to the app (see `run` in cli.mjs).
// The build includes the type check. `onlyFor`: skipped when nothing under those paths differs from main.
const STAGES = [
  [
    { name: "lint", dir: "app", command: "npm run lint" },
    // The longer timeout allows for the busy machine: importing modules inside a test can pass 5 s.
    { name: "unit tests", dir: "app", command: "npm test -- --maxWorkers=4 --minWorkers=1 --testTimeout=30000" },
    { name: "build", dir: "app", command: "npm run build" },
    { name: "merge train tests", dir: ".", command: "node --test scripts/merge-train/test/run.test.mjs scripts/merge-train/test/land.test.mjs scripts/merge-train/test/checks.test.mjs", onlyFor: ["scripts/merge-train"] },
    // The server's tests use the app's own requests, so a change to either can break them.
    { name: "server", dir: "server", command: "npm run typecheck && npm test", onlyFor: ["server", "app/src"] },
  ],
  // Playwright retries just the tests that failed, so the check as a whole needs no second go.
  [{ name: "browser tests", dir: "app", command: "npm run e2e -- --retries=1", retriesItself: true, priority: constants.priority.PRIORITY_NORMAL }],
  [{ name: "account browser tests", dir: "server", command: "npm run e2e -- --retries=1", retriesItself: true, priority: constants.priority.PRIORITY_NORMAL, onlyFor: ["server", "app/src"] }],
];

function freePort() {
  return new Promise((resolve, reject) => {
    const server = createServer().once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });
}

function stop(child) {
  if (process.platform === "win32") spawnSync("taskkill", ["/pid", String(child.pid), "/T", "/F"]);
  else process.kill(-child.pid, "SIGKILL");
}

/** Runs a fixed command line, with its output in a log file. Resolves to true if it exits 0. */
function run(command, cwd, log, { env = {}, minutes = 10, priority } = {}) {
  return new Promise((resolve) => {
    const out = openSync(log, "w");
    const child = spawn(command, {
      cwd,
      shell: true,
      detached: process.platform !== "win32",
      windowsHide: true,
      stdio: ["ignore", out, out],
      env: { ...process.env, ...env },
    });
    if (priority !== undefined && child.pid) setPriority(child.pid, priority);
    const timer = setTimeout(() => {
      writeSync(out, `\nStopped by the merge train: still running after ${minutes} minutes.\n`);
      stop(child);
    }, minutes * MINUTE);
    const finish = (ok) => {
      clearTimeout(timer);
      closeSync(out);
      resolve(ok);
    };
    child.once("error", () => finish(false));
    child.once("exit", (code) => finish(code === 0));
  });
}

/** The tests Playwright reports as flaky (failed, then passed), as listed at the end of its log. */
export function flakyTests(log) {
  const lines = log.replace(/\x1b\[[0-9;]*m/g, "").split(/\r?\n/);
  const start = lines.findIndex((line) => /^\s*\d+ flaky$/.test(line));
  if (start < 0) return [];
  const rest = lines.slice(start + 1);
  const end = rest.findIndex((line) => !/^\s+\S+\.spec\.ts/.test(line));
  return rest.slice(0, end < 0 ? undefined : end).map((line) => line.replace(/[\s─]+$/, "").trim());
}

/** Installs a folder's packages, only when the lockfile differs from what is installed. */
async function install(dir, log) {
  const stamp = join(dir, "node_modules", ".merge-train-lock");
  const wanted = createHash("sha256").update(readFileSync(join(dir, "package-lock.json"))).digest("hex");
  let installed;
  try {
    installed = readFileSync(stamp, "utf8");
  } catch {
    /* first run, or an install that didn't finish */
  }
  if (installed !== wanted) {
    if (!(await run("npm ci --prefer-offline --no-audit --no-fund", dir, log, { minutes: 40 }))) throw new Error(`Installing packages failed, see ${log}`);
    writeFileSync(stamp, wanted);
  }
}

async function prepare(repo, logDir) {
  const app = join(repo.trainDir, "app");
  const server = join(repo.trainDir, "server");
  await install(app, join(logDir, "install.log"));
  if (existsSync(server)) await install(server, join(logDir, "install-server.log"));
  // Fetched once here, so the build and the browser tests don't both try.
  await run("node scripts/fetch-assets.mjs", app, join(logDir, "assets.log"));
}

const isNeeded = (repo, sha, { onlyFor }) => !onlyFor || !gitOk(repo.root, "diff", "--quiet", MAIN, sha, "--", ...onlyFor);

/** Makes the `check` function for runTrain. `skip` names checks to leave out. */
export function createChecker(repo, say, skip = []) {
  const logDir = join(repo.stateDir, "logs", new Date().toISOString().replace(/[:.]/g, "-"));
  mkdirSync(logDir, { recursive: true });

  return async function check(sha, names) {
    checkoutTrain(repo, sha);
    await prepare(repo, logDir);

    const attempt = async ({ name, dir, command, priority }, tag = "") => {
      const log = join(logDir, `${short(sha)}-${name.replaceAll(" ", "-")}${tag}.log`);
      const started = Date.now();
      const ok = await run(command, join(repo.trainDir, dir), log, { env: { BANDMATE_PORT: String(await freePort()) }, priority });
      say(`  ${ok ? "pass" : "FAIL"}  ${name} (${Math.round((Date.now() - started) / 1000)} s)`);
      if (ok) for (const test of flakyTests(readFileSync(log, "utf8"))) say(`  Unreliable: ${test} failed, then passed. Log: ${log}`);
      return { name, log, ok };
    };

    for (const stage of STAGES) {
      const wanted = stage.filter((c) => !skip.includes(c.name) && existsSync(join(repo.trainDir, c.dir)) && (names ? names.includes(c.name) : isNeeded(repo, sha, c)));
      const results = await Promise.all(wanted.map((c) => attempt(c)));
      const failed = [];
      for (const first of results.filter((r) => !r.ok)) {
        const check = wanted.find((c) => c.name === first.name);
        if (check.retriesItself) {
          failed.push(first);
          continue;
        }
        // One more go, alone, so a test that is only sometimes slow doesn't get a branch blamed.
        const again = await attempt(check, "-again");
        if (again.ok) say(`  Unreliable: ${first.name} failed, then passed on the same code. First log: ${first.log}`);
        else failed.push(again);
      }
      if (failed.length) return { failed };
    }
    return { failed: [] };
  };
}
