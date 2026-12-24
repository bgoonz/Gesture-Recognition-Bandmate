// Measures whether the sound keeps up: audio clock progress ("played"), drum notes sent and late, and hand-tracking time. Run it from app/ against a running dev server, in installed Chrome: node scripts/measure-audio.mjs . http://127.0.0.1:5174 "C:/Program Files/Google/Chrome/Application/chrome.exe" 20
// Arguments: <appdir> <url> [chromePath] [seconds]. Without chromePath it uses Playwright's Chromium, whose hand tracking can be far slower.
// Environment: STALL="ms,everyMs" CPU=rate NOCAM=1 HEADED=1 DBG=1 ARGS="extra Chrome flags"
import { createRequire } from "node:module";
import path from "node:path";
const [appDir, url, chrome, secs = "20"] = process.argv.slice(2);
const require = createRequire(path.resolve(appDir, "package.json"));
const { chromium } = require("@playwright/test");
const b = await chromium.launch({ executablePath: chrome && chrome !== "-" ? chrome : undefined, headless: !process.env.HEADED,
  args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream", "--autoplay-policy=no-user-gesture-required", "--enable-blink-features=AudioContextPlaybackStats,AudioRenderCapacity", ...(process.env.ARGS?.split(" ") ?? [])] });
const ctx = await b.newContext({ permissions: ["camera"] });
const page = await ctx.newPage();
await page.route(/browserSynth\.ts/, async (r) => {
  const res = await r.fetch(); let t = await res.text(); const n = t.length;
  t = t.replace(/send\(bytes, timestamp\) \{/, (m) => m + ` if (this.ready) { window.__ctx = window.__native = this.ctx ?? Tone.getContext().rawContext; (window.__sent ??= []).push([performance.now(), timestamp ?? null, bytes[0], bytes[1], bytes[2]]); }`);
  if (t.length === n) console.log("!! hook failed"); await r.fulfill({ response: res, body: t });
});
await page.route(/handTracker\.ts/, async (r) => {
  const res = await r.fetch(); let t = await res.text();
  t = t.replace(/(const result = this\.landmarker\?\.detectForVideo\(video, time\);)/, `const __a = performance.now(); $1 (window.__inf ??= []).push(performance.now() - __a);`)
       .replace("return this.landmarker = ", "return this.landmarker = ");
  if (process.env.NOCAM) t = t.replace(/async detect\(video, time\) \{/, (m) => m + " return [];");
  await r.fulfill({ response: res, body: t });
});
await page.route(/workerHandTracker\.ts/, async (r) => {
  const res = await r.fetch(); let t = await res.text(); const n = t.length;
  t = t.replace("return this.ask({ type: \"detect\", picture, time }, [picture]);", "const __a = performance.now(); return this.ask({ type: \"detect\", picture, time }, [picture]).finally(() => (window.__inf ??= []).push(performance.now() - __a));");
  if (t.length === n) console.log("!! worker hook failed"); await r.fulfill({ response: res, body: t });
});
page.on("console", (m) => (process.env.DBG || /VISION|rror/.test(m.text())) && console.log("page:", m.text().slice(0, 300)));
await page.addInitScript(() => {
  class F { start() { window.say = (t) => this.onresult?.({ resultIndex: 0, results: [Object.assign([{ transcript: t }], { isFinal: true })] }); } stop() {} abort() {} }
  Object.assign(window, { SpeechRecognition: F, webkitSpeechRecognition: F });
  const A = window.AudioContext; window.AudioContext = class extends A { constructor(...a) { super(...a); window.__native = this; } };
  window.__long = []; new PerformanceObserver((l) => l.getEntries().forEach((e) => window.__long.push([e.startTime, e.duration]))).observe({ type: "longtask", buffered: true });
});
await page.goto(url);
await page.getByRole("button", { name: "Start camera + sound" }).click();
await page.getByRole("button", { name: "Yes, listen" }).click();
await page.getByRole("button", { name: "Running" }).waitFor({ timeout: 120000 });
const say = async (t, ms = 2500) => { await page.evaluate((x) => window.say(x), t); await page.waitForTimeout(ms); };
await page.waitForFunction(() => window.say); await page.waitForTimeout(1500);
await say("Kazoo, give me a drum beat with kick, snare and hi-hats");
await say("Kazoo, play a two five one", 5000);
if (process.env.CPU) { const c = await ctx.newCDPSession(page); await c.send("Emulation.setCPUThrottlingRate", { rate: +process.env.CPU }); }
if (process.env.STALL) await page.evaluate(([d, e]) => setInterval(() => { const t = performance.now(); while (performance.now() - t < d); }, e), process.env.STALL.split(",").map(Number));
await page.waitForTimeout(1000);
const S = +secs * 1000;
const r = await page.evaluate(async (S) => {
  const t0 = performance.now(), i0 = window.__inf?.length ?? 0; window.__sent = [];
  const c = window.__ctx; const read = () => { const n = window.__native, a = n?.playbackStats, b = n?.playoutStats; return a ? { u: a.underrunEvents, d: a.underrunDuration * 1000 } : b ? { u: b.fallbackFramesEvents, d: b.fallbackFramesDuration } : null; }; const s0 = read();
  let cap = []; if (c?.renderCapacity) { c.renderCapacity.addEventListener("update", (e) => cap.push([e.averageLoad, e.peakLoad, e.underrunRatio])); c.renderCapacity.start({ updateInterval: 1 }); }
  const a0 = c?.currentTime, gaps = []; let last = performance.now(), on = true;
  const mc = new MessageChannel(); mc.port1.onmessage = () => { const n = performance.now(); if (n - last > 20) gaps.push(n - last); last = n; if (on) setTimeout(() => mc.port2.postMessage(0), 4); }; mc.port2.postMessage(0);
  await new Promise((r) => setTimeout(r, S)); on = false; const t1 = performance.now();
  return { t0, t1, sent: window.__sent, inf: (window.__inf ?? []).slice(i0), long: window.__long.filter((x) => x[0] > t0), gaps, audio: c && { rate: c.sampleRate, base: c.baseLatency, out: c.outputLatency, advanced: (c.currentTime - a0) * 1000 }, stats: s0 ? { cuts: read().u - s0.u, cutMs: Math.round(read().d - s0.d) }: null, cap };
}, S);
const q = (a, p) => a.length ? [...a].sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(p * a.length))].toFixed(1) : "-";
const dr = r.sent.filter((x) => x[2] === 0x99 && x[4] > 0 && x[1] !== null);
const lead = dr.map((x) => x[1] - x[0]);
const hats = dr.filter((x) => x[3] === 42).map((x) => x[1]); const d = hats.slice(1).map((x, i) => x - hats[i]); const beat = +q(d, .5);
const missing = d.reduce((n, x) => n + Math.max(0, Math.round(x / beat) - 1), 0);
console.log(JSON.stringify({ env: { STALL: process.env.STALL, CPU: process.env.CPU, NOCAM: process.env.NOCAM }, wall: Math.round(r.t1 - r.t0),
  drumNotes: dr.length, hats: hats.length, hatsDue: Math.round((r.t1 - r.t0) / 333.33), played: r.audio && Math.round(100 * r.audio.advanced / (r.t1 - r.t0)) + '%', hatGapMs: beat, hatsMissing: missing, lead: { min: q(lead, 0), p5: q(lead, .05), p50: q(lead, .5) }, late: lead.filter((x) => x < 0).length,
  inference: { n: r.inf.length, p50: q(r.inf, .5), p95: q(r.inf, .95), max: q(r.inf, 1) }, mainGap: { p50: q(r.gaps, .5), p95: q(r.gaps, .95), max: q(r.gaps, 1), over60: r.gaps.filter((x) => x > 60).length }, long: r.long.length,
  audio: r.audio, underruns: r.stats, cap: r.cap.slice(-3) }));
if (process.env.DBG) console.log((await page.locator(".caption").allTextContents()), (await page.locator("#log").allTextContents()).join(" ").slice(0,600));
await b.close();
