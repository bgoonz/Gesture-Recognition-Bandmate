import { expect, test, type Page } from "@playwright/test";
import { play } from "../src/core/drummer/testing";

/**
 * Stands in for the microphone: it hears the app's own sound, late and quieter, as from the
 * laptop's speakers, and claps that start when the test says so.
 */
async function fakeMicrophone(page: Page, claps: number[], speakers = 0.5) {
  const seconds = (claps.at(-1) ?? 0) + 1;
  const sound = Array.from(play(claps.map((at) => ({ sound: "clap", at, volume: 0.6 })), seconds));
  await page.addInitScript(({ sound, speakers }) => {
    const w = window as unknown as { clapNow: () => void };
    let own: MediaStream | null = null;
    const make = AudioContext.prototype.createMediaStreamDestination;
    let mine = false;
    AudioContext.prototype.createMediaStreamDestination = function () {
      const d = make.call(this);
      if (!mine) own = d.stream;
      return d;
    };
    const camera = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    navigator.mediaDevices.getUserMedia = async (o) => {
      if (!o?.audio) return camera(o);
      const ctx = new AudioContext({ sampleRate: 48000 });
      mine = true;
      const out = ctx.createMediaStreamDestination();
      mine = false;
      if (own) ctx.createMediaStreamSource(own).connect(new DelayNode(ctx, { delayTime: 0.08 })).connect(new GainNode(ctx, { gain: speakers })).connect(out);
      w.clapNow = () => {
        const buffer = ctx.createBuffer(1, sound.length, 48000);
        buffer.copyToChannel(Float32Array.from(sound), 0);
        const source = new AudioBufferSourceNode(ctx, { buffer });
        source.connect(out);
        source.start();
      };
      return out.stream;
    };
  }, { sound, speakers });
}
const clap = (page: Page) => page.evaluate(() => (window as unknown as { clapNow: () => void }).clapNow());
const beats = (bpm: number, count: number) => Array.from({ length: count }, (_, i) => 0.3 + (i * 60) / bpm);

const saved = (page: Page, settings: object) => page.addInitScript((s) => localStorage.getItem("bandmate.settings.v1") ?? localStorage.setItem("bandmate.settings.v1", JSON.stringify(s)), { micAsked: true, kazoo: false, ...settings });

async function start(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: "Start camera + sound" }).click();
  await expect(page.getByRole("button", { name: "Camera on" })).toBeVisible({ timeout: 90_000 });
}
const status = (page: Page) => page.locator(".drummer-status").first();
/** The sound check heard the app. On a busy computer it may not be sure how late; everything must work then too. */
const HEARD_ITSELF = /leaves it out|wasn't clear/;

test("four claps count in, and the tempo follows the clapping", async ({ page }) => {
  await fakeMicrophone(page, beats(108, 16));
  await saved(page, { followTempo: true, bpm: 90 });
  await start(page);
  await expect(page.locator(".tempo")).toContainText("waiting for your beat");
  await page.getByRole("button", { name: /Settings/ }).click();
  await expect(status(page)).toContainText("Listening for hits", { timeout: 15_000 });
  await expect(status(page)).toContainText(HEARD_ITSELF);
  await clap(page);
  await expect(page.locator(".tempo")).toContainText("following you", { timeout: 10_000 });
  await expect.poll(async () => Math.abs(Number(await page.getByLabel("Tempo (BPM)").inputValue()) - 108), { timeout: 12_000 }).toBeLessThanOrEqual(1);
});

test("the app's own drums, bass and click don't move its tempo or count as the drummer", async ({ page }) => {
  await fakeMicrophone(page, [0.3], 1);
  await saved(page, { followTempo: true, metro: true, bpm: 97 });
  await start(page);
  await page.getByRole("button", { name: /Settings/ }).click();
  await expect(status(page)).toContainText(HEARD_ITSELF, { timeout: 15_000 });
  await page.getByRole("button", { name: "Close" }).click();
  await page.getByRole("button", { name: /Play/ }).first().click();
  await page.getByRole("button", { name: "Details" }).click();
  for (const name of ["Congas", "Shaker", "Bass groove", "Arpeggio"]) await page.getByRole("button", { name }).click();
  await page.keyboard.press("1");
  await page.waitForTimeout(10_000);
  await expect(page.locator(".tempo")).toContainText("waiting for your beat");
  await expect(page.getByLabel("Tempo (BPM)")).toHaveValue("97");
});

test("teach a clap, and it plays what it was given", async ({ page }) => {
  await fakeMicrophone(page, beats(75, 8));
  await saved(page, {});
  await start(page);
  await page.getByRole("button", { name: /Train/ }).first().click();
  const card = page.locator(".drum-hits");
  await card.getByLabel("Hits play things").check();
  await card.getByRole("button", { name: "+ New hit" }).click();
  await card.getByText("What it plays").click();
  await card.getByRole("button", { name: "Rhythm", exact: true }).click();
  await card.getByRole("button", { name: "Congas" }).click();
  await card.getByRole("button", { name: "Teach the sound" }).click();
  await expect(card).toContainText("0 of 8", { timeout: 15_000 });
  await clap(page);
  await expect(card).toContainText("sound taught", { timeout: 15_000 });
  await page.getByRole("button", { name: /Play/ }).first().click();
  await page.getByRole("button", { name: "Details" }).click();
  await clap(page);
  await expect(page.locator("#log")).toContainText("Hit 1 → rhythm on/off: congas", { timeout: 10_000 });
});

test("a MIDI pad needs no microphone", async ({ page }) => {
  await page.addInitScript(() => {
    const w = window as unknown as { hitPad: (note: number) => void };
    const kit = Object.assign(new EventTarget(), { id: "kit", name: "Drum kit", type: "input", state: "connected" });
    w.hitPad = (note) => kit.dispatchEvent(Object.assign(new Event("midimessage"), { data: new Uint8Array([0x99, note, 100]) }));
    Object.defineProperty(navigator, "requestMIDIAccess", { value: async () => ({ inputs: new Map([["kit", kit]]), outputs: new Map(), onstatechange: null }) });
  });
  const hit = (note: number) => page.evaluate((n) => (window as unknown as { hitPad: (n: number) => void }).hitPad(n), note);
  await saved(page, { hitTriggers: true });
  await start(page);
  await page.getByRole("button", { name: /Train/ }).first().click();
  const card = page.locator(".drum-hits");
  await card.getByRole("button", { name: "+ New hit" }).click();
  await card.getByRole("button", { name: "Use a MIDI pad" }).click();
  await hit(40);
  await expect(card).toContainText("pad: note 40 on Drum kit");
  await expect(card).not.toContainText("Listening for hits");
  await page.getByRole("button", { name: /Play/ }).first().click();
  await hit(38);
  await hit(40);
  await expect(page.locator(".caption")).toContainText("No sections saved yet");
});
