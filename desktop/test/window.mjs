// Runs the built app, clicks in its window, and checks what comes out of its MIDI port: notes on
// time, and none left hanging when the page freezes, crashes, or the app is told to stop.
// Linux only (tauri-driver has no Mac version), with pretend ports. See README.md for how to run it.
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, test } from "node:test";
import { fileURLToPath } from "node:url";

const APP = process.env.BANDMATE_APP ?? fileURLToPath(new URL("../target/debug/bandmate", import.meta.url));
const DRIVER = "http://127.0.0.1:4444";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function until(what, check, ms = 20_000) {
  const end = Date.now() + ms;
  let last;
  while (Date.now() < end) {
    try {
      const got = await check();
      if (got) return got;
    } catch (e) {
      last = e;
    }
    await sleep(50);
  }
  throw new Error(`waited ${ms} ms for ${what}`, { cause: last });
}

let driver, session, log, home;

async function ask(method, path, body) {
  const res = await fetch(`${DRIVER}${path}`, { method, body: body && JSON.stringify(body), signal: AbortSignal.timeout(method === "DELETE" ? 3000 : 30_000) });
  const { value } = await res.json();
  if (value?.error) throw new Error(`${value.error}: ${value.message}`);
  return value;
}
const run = (script, ...args) => ask("POST", `/session/${session}/execute/sync`, { script, args });
const press = (text) =>
  until(`the button "${text}"`, () =>
    run(`const b = [...document.querySelectorAll("button")].find((b) => !b.disabled && b.textContent.trim().startsWith(arguments[0])); b?.click(); return !!b;`, text),
  );

/** Everything the port was sent: [ms, status, data1, data2]. */
const sent = () =>
  existsSync(log)
    ? readFileSync(log, "utf8").trim().split("\n").filter(Boolean).map((line) => {
        const [t, ...bytes] = line.split(" ");
        return [Number(t), ...bytes.map((b) => parseInt(b, 16))];
      })
    : [];
function held() {
  const notes = new Set();
  for (const [, status, note, velocity] of sent()) {
    const key = `${status & 15}:${note}`;
    if ((status & 0xf0) === 0x90 && velocity) notes.add(key);
    else if ([0x80, 0x90].includes(status & 0xf0)) notes.delete(key);
  }
  return [...notes];
}

/** The processes of this run of the app, by name. */
const processes = (name) =>
  execFileSync("ps", ["-eo", "pid=,comm="], { encoding: "utf8" }).trim().split("\n").map((l) => l.trim().split(/\s+/)).filter(([pid, comm]) => {
    if (!comm.startsWith(name)) return false;
    try {
      return readFileSync(`/proc/${pid}/environ`, "utf8").includes(log);
    } catch {
      return false;
    }
  }).map(([pid]) => Number(pid));

async function open(env = {}) {
  home = mkdtempSync(join(tmpdir(), "bandmate-"));
  log = join(home, "midi.log");
  mkdirSync(join(home, "Downloads"));
  writeFileSync(join(home, "user-dirs.dirs"), 'XDG_DOWNLOAD_DIR="$HOME/Downloads"\n');
  driver = spawn("tauri-driver", [], { env: { ...process.env, HOME: home, XDG_DATA_HOME: home, XDG_CONFIG_HOME: home, XDG_CACHE_HOME: home, BANDMATE_FAKE_MIDI: log, ...env }, stdio: process.env.VERBOSE ? "inherit" : "ignore" });
  await until("the driver", () => fetch(`${DRIVER}/status`));
  ({ sessionId: session } = await ask("POST", "/session", { capabilities: { alwaysMatch: { "tauri:options": { application: APP } } } }));
}

/** Playing through the pretend Logic. */
async function start() {
  await press("Start camera + sound");
  // There is no camera, so an alert says so. That comes after hand tracking has loaded and looked at its first picture.
  await until("hand tracking", () => run(`return /camera/i.test(document.querySelector(".alert")?.textContent)`));
  await press("② Play");
  await press("⚙ Settings");
  await press("Logic");
  await until("the connection", () => run(`return document.body.textContent.includes("Notes go to “Bandmate”")`));
}

async function close() {
  if (session) await ask("DELETE", `/session/${session}`).catch(() => {});
  session = undefined;
  // A crashed page leaves the app and the driver's helper running, and the next app would hand over to that one.
  for (const pid of ["bandmate", "WebKitWebDriver", "tauri-driver"].flatMap(processes)) process.kill(pid, "SIGKILL");
  if (driver && driver.exitCode === null && driver.signalCode === null) await new Promise((r) => driver.once("exit", r));
  driver = undefined;
}

beforeEach(() => open());
afterEach(close);

/** How well the shaker, which plays every 16th, kept to `bpm`. */
function checkShaker(t, bpm) {
  const shaker = sent().filter(([, status, , velocity]) => status === 0x99 && velocity).map(([at]) => at);
  const step = 60_000 / bpm / 4;
  const steps = shaker.map((at) => (at - shaker[0]) / step);
  const off = steps.map((s) => Math.abs(s - Math.round(s)) * step).sort((a, b) => a - b);
  const missed = Math.round(steps.at(-1)) + 1 - shaker.length;
  const middle = off[off.length >> 1];
  t.diagnostic(`${shaker.length} shaker notes at ${bpm} BPM, ${missed} missed; off by ${middle.toFixed(2)} ms in the middle, ${off.at(-1).toFixed(2)} ms at worst`);
  assert.ok(shaker.length > 20);
  assert.equal(missed, 0);
  assert.ok(middle < 5, "on the beat");
}

test("a drum pattern and a chord arrive on the beat", async (t) => {
  await start();
  await press("⚡ Right away"); // which makes it "Next bar"
  await press("Shaker");
  await sleep(500);
  await press("IV");
  await sleep(6000);
  checkShaker(t, 90); // the app's own tempo
  const chord = sent().filter(([, status, , velocity]) => status === 0x90 && velocity);
  assert.equal(chord.length, 3);
  const [, , , loudness] = sent().find(([at, status]) => status === 0x99 && Math.abs(at - chord[0][0]) < 5) ?? [];
  assert.equal(loudness, 100, "the chord comes in with the shaker's accent");
});

test("it follows Logic's clock", async (t) => {
  await close();
  await open({ BANDMATE_FAKE_BPM: "140" });
  await start();
  await until("the tempo", () => run(`return document.body.textContent.includes("140 · from Logic")`));
  await press("Shaker");
  await sleep(5000);
  checkShaker(t, 140);
});

test("a sign set is saved to the Downloads folder", async () => {
  await press("① Train");
  await press("Save to file");
  const file = join(home, "Downloads", "bandmate-main.json");
  await until("the file", () => existsSync(file) && JSON.parse(readFileSync(file, "utf8")));
});

test("a frozen page is silenced, and plays on when it is back", async () => {
  await start();
  await press("I");
  await until("the chord", () => held().length);
  const freeze = run("const end = Date.now() + 5000; while (Date.now() < end);");
  await until("silence", () => !held().length, 4500);
  await freeze;
  await until("the chord again", () => held().length);
});

test("a crashed page is silenced", async () => {
  await start();
  await press("I");
  await until("the chord", () => held().length);
  const [page] = processes("WebKitWebProc");
  process.kill(page, "SIGKILL");
  await until("silence", () => !held().length, 5000);
});

test("nothing is left hanging when the app is told to stop", async () => {
  await start();
  await press("I");
  await until("the chord", () => held().length);
  const [app] = processes("bandmate");
  process.kill(app, "SIGTERM");
  await until("silence", () => !held().length, 1000);
});
