import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { handFeature } from "../src/core/signs/features";
import { handAt, rng } from "../src/core/signs/motion/testing";
import { fakeHands, fakeMidi } from "./support/fakes";

const BUS = "IAC Driver Bandmate";
const CLOCK = "IAC Driver Bandmate Clock";
const PEDAL = "Pedal";

const r = rng(5);
const hand = (open: number) => handAt(0.5 + r() * 0.002, 0.5, { size: 0.12, open });
const samples = (open: number) => Array.from({ length: 12 }, () => handFeature(hand(open + r() * 0.03), "Right"));
const SIGNS = {
  kind: "bandmate-vocabulary", version: 3, name: "Gig",
  signs: [
    { id: "rest", name: "Just playing", intent: { type: "NONE" }, variants: [{ id: "v1", samples: samples(0) }] },
    { id: "one", name: "Open", intent: { type: "SET_CHORD", degree: 0 }, variants: [{ id: "v2", samples: samples(1) }] },
    { id: "four", name: "Half", intent: { type: "SET_CHORD", degree: 3 }, variants: [{ id: "v3", samples: samples(0.5) }] },
  ],
};
/** The signs above were made for a square picture; the camera's is wider. */
const show = (page: Page, open: number | null) =>
  page.evaluate((lm) => {
    const video = document.querySelector("video")!;
    const wider = video.videoWidth / video.videoHeight;
    window.hands = lm ? [{ lm: lm.map((p) => ({ ...p, x: 0.5 + (p.x - 0.5) / wider })), handedness: "Right" }] : [];
  }, open === null ? null : hand(open));

const settings = (page: Page, patch: object) => page.addInitScript((s) => localStorage.getItem("bandmate.settings.v1") ?? localStorage.setItem("bandmate.settings.v1", JSON.stringify({ micAsked: true, kazoo: false, ...s })), patch);
const start = async (page: Page) => {
  await page.getByRole("button", { name: "Start camera + sound" }).click();
  await expect(page.getByRole("button", { name: "Camera on" })).toBeVisible({ timeout: 90_000 });
};
const chord = (page: Page) => page.locator(".now .chord, .now-playing .chord");
const status = (page: Page) => page.locator("[aria-label=Details] > p.status, main > section:first-child p.status");

test("soundcheck: from the first press to one large Play button", async ({ page }) => {
  await fakeMidi(page, [BUS], [CLOCK, PEDAL]);
  await fakeHands(page);
  await settings(page, { midiOut: BUS, mute: true, switches: { panic: { kind: "midi", port: PEDAL, message: "cc", channel: 0, number: 64 }, talk: null } });
  await page.goto("/");
  await page.locator("input[type=file]").setInputFiles({ name: "gig.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(SIGNS)) });
  await page.getByRole("button", { name: "Soundcheck" }).click();
  const check = page.getByRole("region", { name: "Soundcheck" });
  const line = (label: string) => check.getByRole("listitem").filter({ has: page.getByText(label, { exact: true }) });
  const ticked = (label: string) => expect(line(label), label).toHaveClass("ok", { timeout: 15_000 });

  await check.getByRole("button", { name: "Start" }).click();
  await ticked("Camera and light");
  await ticked("Logic");

  // Each sign once: ticked, and silent.
  await show(page, 1);
  await expect(line("Your signs").locator(".tag.shown")).toHaveText("✓ Open");
  await expect(chord(page)).toHaveText("—");
  await show(page, null);
  await page.waitForTimeout(500);
  await show(page, 0.5);
  await ticked("Your signs");
  await show(page, null);

  await line("Sound").getByRole("button", { name: "Play a chord" }).click();
  await expect(chord(page)).toHaveText("D");
  await line("Sound").getByRole("button", { name: "No" }).click();
  await expect(line("Sound")).toContainText("tracks are armed");
  await line("Sound").getByRole("button", { name: "Play it again" }).click();
  await line("Sound").getByRole("button", { name: "Yes" }).click();
  await ticked("Sound");
  await expect(chord(page)).toHaveText("—", { timeout: 5000 }); // it stops by itself

  await page.evaluate((c) => window.midi.clock(c, 126, true), CLOCK);
  await expect(line("Logic's tempo")).toContainText("126");
  await page.evaluate((p) => window.midi.hear(p, [0xb0, 64, 127]), PEDAL);
  await ticked("Foot switch or pad");

  await expect(check.getByRole("button", { name: "Play anyway (1 not ticked)" })).toBeVisible();
  const download = page.waitForEvent("download");
  await line("Backup").getByRole("button", { name: "Save to file" }).click();
  const file = JSON.parse(await readFile(await (await download).path(), "utf8")) as { signs: { name: string }[] };
  expect(file.signs.map((s) => s.name)).toEqual(expect.arrayContaining(["Open", "Half"]));
  await ticked("Backup");

  await check.getByRole("button", { name: "Play", exact: true }).click();
  await expect(check).toHaveCount(0);
  await show(page, 1);
  await expect(chord(page)).toHaveText("D", { timeout: 10_000 }); // and now they play

  // The backup is remembered, until the signs change.
  await page.getByRole("button", { name: "Details" }).click();
  await page.getByRole("button", { name: "Soundcheck" }).click();
  await ticked("Backup");
});

test("Logic's port goes away and comes back: the chord, the drone and the knobs move to this computer and back", async ({ page }) => {
  await fakeMidi(page, [BUS], [CLOCK]);
  await fakeHands(page);
  await settings(page, { midiOut: BUS, mute: true });
  await page.goto("/");
  await start(page);
  await page.keyboard.press("1");
  await page.keyboard.press("d");
  await expect(chord(page)).toHaveText("D");
  await page.evaluate((b) => window.midi.plug(b, false), BUS);
  await expect(status(page)).toContainText("browser sound is on until it comes back");
  await expect(chord(page)).toHaveText("D"); // started again, on this computer

  await page.evaluate((b) => { window.midi.sent.length = 0; window.midi.plug(b, true); }, BUS);
  await expect(status(page)).toContainText("connected");
  const sounding = () => page.evaluate(() => {
    const on = new Set<string>();
    for (const { bytes: [s, n, v] } of window.midi.sent) {
      if ((s & 0xf0) === 0x90 && v) on.add(`${(s & 15) + 1}:${n}`);
      if ((s & 0xf0) === 0x80) on.delete(`${(s & 15) + 1}:${n}`);
      if ((s & 0xf0) === 0xb0 && n === 123) for (const x of on) if (x.startsWith(`${(s & 15) + 1}:`)) on.delete(x);
    }
    return [...on].map((x) => Number(x.split(":")[0]));
  });
  await expect.poll(async () => [...new Set(await sounding())].sort()).toEqual([1, 2, 3, 4]);
  expect(await page.evaluate(() => window.midi.sent.filter((m) => m.bytes[0] === 0xbf && m.bytes[1] >= 20 && m.bytes[1] <= 23).length)).toBeGreaterThanOrEqual(4);
});

test("Logic's clock is lost mid-song: the beat goes on without a gap, and Logic takes over again", async ({ page }) => {
  await fakeMidi(page, [BUS], [CLOCK]);
  await fakeHands(page);
  await settings(page, { midiOut: BUS, mute: true, bpm: 90 });
  await page.goto("/");
  await start(page);
  await page.evaluate((c) => window.midi.clock(c, 120, true), CLOCK);
  const tempo = page.locator("header .tempo");
  await expect(tempo).toContainText("120 · from Logic");
  await page.getByRole("button", { name: /② Play/ }).click();
  await page.getByRole("button", { name: "Details" }).click();
  await page.getByRole("button", { name: "Shaker" }).click();
  const shakes = () => page.evaluate(() => window.midi.sent.filter((m) => m.bytes[0] === 0x99 && m.bytes[1] === 70).map((m) => m.at!));
  await expect.poll(async () => (await shakes()).length, { timeout: 10_000 }).toBeGreaterThan(8);

  await page.evaluate((c) => window.midi.plug(c, false), CLOCK);
  await expect(status(page)).toContainText("keeping its tempo");
  await expect(page.getByLabel("Tempo (BPM)")).toHaveValue("120");
  await expect(tempo).toContainText("keeping Logic's tempo");
  await page.waitForTimeout(2000);
  await page.evaluate((c) => window.midi.plug(c, true), CLOCK);
  await expect(status(page)).toContainText("Logic's clock is back", { timeout: 10_000 });
  await expect(tempo).toContainText("120 · from Logic");
  await page.waitForTimeout(1000);

  // Every 16th is there, 125 ms after the one before, straight through both changes.
  const at = await shakes();
  const gaps = at.slice(1).map((x, i) => x - at[i]);
  expect(at.length).toBeGreaterThan(30);
  expect(Math.min(...gaps)).toBeGreaterThan(105);
  expect(Math.max(...gaps)).toBeLessThan(145);
});

test("a foot switch and a key are chosen by pressing them; panic works from both, and Esc cancels choosing", async ({ page }) => {
  await fakeMidi(page, [BUS], [CLOCK, PEDAL, BUS]);
  await fakeHands(page);
  await settings(page, { midiOut: BUS, mute: true });
  await page.goto("/");
  await start(page);
  await page.getByRole("button", { name: /Settings/ }).click();
  const panic = page.getByRole("group", { name: "Switch that stops everything" });
  await panic.getByRole("button", { name: "Choose" }).click();
  await expect(panic).toContainText("Press it now…");
  await page.evaluate((b) => window.midi.hear(b, [0x90, 60, 100]), BUS); // the app's own notes, coming back
  await expect(panic).toContainText("Press it now…");
  await page.evaluate((p) => window.midi.hear(p, [0x99, 36, 100]), PEDAL);
  await expect(panic).toContainText("note 36 on Pedal");

  const talk = page.getByRole("group", { name: "Switch to talk to Kazoo" });
  await talk.getByRole("button", { name: "Choose" }).click();
  await page.keyboard.press("Escape");
  await expect(talk).not.toContainText("Press it now…");
  await expect(panic).toBeVisible(); // Settings stayed open
  await page.getByRole("button", { name: "Close" }).click();

  await page.keyboard.press("1");
  await expect(chord(page)).toHaveText("D");
  await page.evaluate((p) => window.midi.hear(p, [0x99, 36, 100]), PEDAL);
  await expect(chord(page)).toHaveText("—");

  await page.getByRole("button", { name: /Settings/ }).click();
  await panic.getByRole("button", { name: "Change" }).click();
  await page.keyboard.press("PageDown");
  await expect(panic).toContainText("the Page Down key");
  await page.getByRole("button", { name: "Close" }).click();
  await page.keyboard.press("1");
  await expect(chord(page)).toHaveText("D");
  await page.waitForTimeout(1600);
  await page.keyboard.press("PageDown");
  await expect(chord(page)).toHaveText("—");
});

test("holding the talk switch makes Kazoo listen, even with the window behind Logic", async ({ page }) => {
  await fakeMidi(page, [BUS], [PEDAL]);
  await fakeHands(page);
  await settings(page, { switches: { panic: null, talk: { kind: "midi", port: PEDAL, message: "cc", channel: 0, number: 64 } } });
  await page.addInitScript(() => {
    class Quiet { start() {} stop() {} abort() {} }
    Object.assign(window, { SpeechRecognition: Quiet, webkitSpeechRecognition: Quiet });
  });
  await page.goto("/");
  await start(page);
  await page.evaluate((p) => window.midi.hear(p, [0xb0, 64, 127]), PEDAL);
  const badge = page.locator(".kazoo-badge");
  await expect(badge).toContainText("Kazoo is listening…");
  await page.evaluate(() => window.dispatchEvent(new Event("blur")));
  await page.waitForTimeout(3500);
  await expect(badge).toContainText("Kazoo is listening…");
  await page.evaluate((p) => window.midi.hear(p, [0xb0, 64, 0]), PEDAL);
  await expect(badge).toHaveCount(0, { timeout: 6000 });
});

test("the timing nudge moves what lands in time, and nothing else", async ({ page }) => {
  await page.goto("/");
  const at = await page.evaluate(async () => {
    const load = (path: string) => import(/* @vite-ignore */ path);
    const { Bandmate } = await load("/src/bandmate/Bandmate.ts");
    const app = new Bandmate();
    const times: (number | undefined)[] = [];
    app.midiOut = { send: (_: number[], t?: number) => times.push(t) };
    app.controls.set("timing_nudge", -40);
    app.out.send([0x90, 60, 90], 5000);
    app.out.send([0x90, 62, 90]);
    app.midiOut = null;
    app.dispose();
    return times;
  });
  expect(at).toEqual([4960, undefined]);
});
