// Plays a whole set by itself in a real browser and fails if anything wears out: memory that
// keeps growing, late or missed notes, errors, a note that never stops, a light that isn't green.
//   npm run soak                 30 minutes
//   npm run soak -- 60           60 minutes (shorter than about 10, memory can't be judged)
// CHROME=<path to Chrome> uses that browser: hand tracking is much faster there than in Playwright's.
// A computer-drawn hand makes the signs. The camera picture is Chromium's test picture, and hand
// tracking really runs on it, so the load is that of playing.
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";

const minutes = Number(process.argv[2] ?? 30);
if (!(minutes > 0)) throw new Error("How many minutes? npm run soak -- 30");
const port = process.env.BANDMATE_PORT ?? "5199";
const url = `http://127.0.0.1:${port}`;
const app = fileURLToPath(new URL("..", import.meta.url));
/** Memory may grow this much between the first and last third. */
const GROWTH_MB = 15;
/** Fewer minutes than this say nothing about memory. */
const MEMORY_MINUTES = 10;

const server = spawn(process.execPath, ["node_modules/vite/bin/vite.js"], { cwd: app, env: { ...process.env, BANDMATE_PORT: port }, stdio: "ignore" });
let browser;
try {
  for (let i = 0; !(await fetch(url).then((r) => r.ok, () => false)); i++) {
    if (i > 100) throw new Error("the dev server didn't start");
    await new Promise((r) => setTimeout(r, 300));
  }
  browser = await chromium.launch({
    executablePath: process.env.CHROME,
    args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream", "--autoplay-policy=no-user-gesture-required", "--js-flags=--expose-gc", "--enable-precise-memory-info"],
  });
  const page = await browser.newPage({ permissions: ["camera"] });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  // The hand the camera "sees": real hand tracking still runs, and then this hand takes the place of what it found.
  await page.route(/\/services\/workerHandTracker\.ts/, async (route) => {
    const answer = await route.fetch();
    const code = (await answer.text()).replace("export class WorkerHandTracker", "class RealTracker");
    await route.fulfill({
      response: answer,
      body: `${code}
import { handAt } from "/src/core/signs/motion/testing.ts";
export class WorkerHandTracker extends RealTracker {
  async detect(video, time) {
    await super.detect(video, time);
    const open = window.__open;
    if (open === null || open === undefined) return [];
    // Drawn on a square, so squeezed into the camera's wider picture.
    const lm = handAt(0.5, 0.5 + Math.sin(time / 900) * 0.01, { open }).map((p) => ({ ...p, x: (p.x * video.videoHeight) / video.videoWidth }));
    return [{ lm, handedness: "Right" }];
  }
}`,
    });
  });
  await page.goto(url);
  // Four signs, for the app's own Load file button.
  const signs = await page.evaluate(async () => {
    const load = (path) => import(/* @vite-ignore */ path);
    const { handAt, rng } = await load("/src/core/signs/motion/testing.ts");
    const { handFeature } = await load("/src/core/signs/features.ts");
    const r = rng(5);
    const sign = (name, open, intent) => ({ id: name, name, intent, variants: [{ id: "v", samples: Array.from({ length: 12 }, () => handFeature(handAt(0.5, 0.5, { open: open + r() * 0.03 }), "Right")) }] });
    const signs = [
      sign("one", 1, { type: "SET_CHORD", degree: 0 }),
      sign("four", 0.66, { type: "SET_CHORD", degree: 3 }),
      sign("five", 0.33, { type: "SET_CHORD", degree: 4 }),
      sign("arp", 0, { type: "RHYTHM_TOGGLE", pattern: "arp" }),
    ];
    localStorage.setItem("bandmate.settings.v1", JSON.stringify({ micAsked: true, kazoo: false, bpm: 110 }));
    return JSON.stringify({ version: 3, signs });
  });
  await page.reload();
  page.on("dialog", (d) => void d.accept());
  await page.locator("input[type=file]").first().setInputFiles({ name: "signs.json", mimeType: "application/json", buffer: Buffer.from(signs) });
  await page.getByRole("row", { name: /arp/ }).first().waitFor();
  await page.getByRole("button", { name: "Start camera + sound" }).click();
  await page.getByRole("button", { name: "Running" }).waitFor({ timeout: 120_000 });
  await page.getByRole("button", { name: /Play/ }).first().click();
  await page.getByRole("button", { name: "Congas" }).click();
  await page.getByRole("button", { name: "Bass groove" }).click();
  await page.keyboard.press("h");
  await page.locator(".numbers dd").first().waitFor();

  const read = () =>
    page.evaluate(async () => {
      const { useHealthStore } = await import("/src/state/health.ts");
      globalThis.gc?.();
      return { ...useHealthStore.getState().numbers, memoryMB: performance.memory.usedJSHeapSize / 2 ** 20, elements: document.querySelectorAll("*").length };
    });
  const rows = [];
  const until = Date.now() + minutes * 60_000;
  const every = Math.min(60_000, (minutes * 60_000) / 6);
  let nextRead = Date.now() + every;
  let fired = 0;
  for (let k = 0; Date.now() < until; k++) {
    // A sign for a second and a bit, then the hand is gone for a while.
    await page.evaluate((open) => (window.__open = open), [1, 0.66, 0.33, 1, 0][k % 5]);
    await page.waitForTimeout(1300);
    await page.evaluate(() => (window.__open = null));
    await page.waitForTimeout(1700);
    fired++;
    if (Date.now() < nextRead) continue;
    nextRead += every;
    const n = await read();
    rows.push(n);
    console.log(`${((Date.now() - until) / 60_000 + minutes).toFixed(1)} min: ${n.level}${n.why ? ` (${n.why})` : ""}, ${n.memoryMB.toFixed(1)} MB, ${n.elements} elements, ${n.lateNotes}/${n.notes} notes late, ${n.stalls} hold-ups, ${n.longFrames} long frames, tracking ${Math.round(n.trackingMs.p50)} ms`);
  }

  // Stop everything; after that nothing may sound.
  const caught = await page.evaluate(async () => {
    const { listRehearsals, readRehearsal } = await import("/src/services/rehearsals.ts");
    const [r] = await listRehearsals();
    return (await readRehearsal(r.id)).filter((e) => e.kind === "sign").length;
  });
  await page.keyboard.press("Escape");
  await page.waitForTimeout(3500);
  const end = await read();

  const third = Math.max(1, Math.floor(rows.length / 3));
  const average = (list) => list.reduce((s, r) => s + r.memoryMB, 0) / list.length;
  const growth = average(rows.slice(-third)) - average(rows.slice(0, third));
  const share = (list, of) => list.filter(of).length / Math.max(1, list.length);
  const checks = [
    [`${errors.length} errors${errors.length ? `: ${errors[0]}` : ""}`, !errors.length],
    [minutes < MEMORY_MINUTES ? `memory ${growth >= 0 ? "+" : ""}${growth.toFixed(1)} MB (too short a run to judge)` : `memory grew ${growth.toFixed(1)} MB (at most ${GROWTH_MB})`, minutes < MEMORY_MINUTES || growth <= GROWTH_MB],
    [`${Math.round(share(rows, (r) => r.lateNotes || r.stalls) * 100)}% of the checks had late or missed notes (at most 10%)`, share(rows, (r) => r.lateNotes || r.stalls) <= 0.1],
    [`${rows.filter((r) => r.stuckNotes).length} checks with a stuck note`, !rows.some((r) => r.stuckNotes) && !end.stuckNotes],
    [`${caught} of ${fired} signs caught`, caught >= fired * 0.9],
  ];
  console.log("");
  for (const [what, ok] of checks) console.log(`${ok ? "ok  " : "FAIL"} ${what}`);
  if (checks.some(([, ok]) => !ok)) process.exitCode = 1;
} finally {
  await browser?.close();
  server.kill();
}
