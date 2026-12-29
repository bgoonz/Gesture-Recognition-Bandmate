// The worst thing that can happen on stage is a note that never stops. The whole app plays random
// things in random order, and every note that started has to stop.
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Intent } from "../core/intents/intents";
import { ALL_NOTES_OFF, channelOf } from "../core/midi/contract";
import { NoteLedger } from "../core/midi/noteLedger";
import { generateHands } from "../core/replay/generated";
import { unpackHands } from "../core/replay/handsFile";
import { METERS } from "../core/music/meter";
import { LOOKAHEAD_MS, PANIC_REPEAT_MS } from "../core/scheduler/scheduler";
import type { Part } from "../core/rhythm/part";
import { handFeature } from "../core/signs/features";
import { handAt, rng } from "../core/signs/motion/testing";
import { talkToApp } from "./talkToApp";

const bass: Part = { id: "b", name: "Funk bass", kind: "bass", meter: "4/4", code: 'n("0 ~ 4 ~")', request: "a funk bass" };
const INTENTS: Intent[] = [
  ...[0, 1, 3, 4, 5].map((degree) => ({ type: "SET_CHORD", degree }) as const),
  { type: "SET_CHORD", degree: 0, change: "minor" },
  { type: "PLAY_CHORD", root: 11, quality: "minor" },
  { type: "DRONE_NOTE", note: 2 }, { type: "DRONE_TOGGLE" },
  { type: "PAUSE" }, { type: "CHORD_OFF" }, { type: "RHYTHM_STOP" }, { type: "STOP_ALL" },
  { type: "STOP_FOR", what: { type: "PAUSE" }, bars: 1 }, { type: "STOP_FOR", what: { type: "CHORD_OFF" }, bars: 2 },
  { type: "RHYTHM_TOGGLE", pattern: "congas" }, { type: "RHYTHM_TOGGLE", pattern: "bassGroove" }, { type: "RHYTHM_TOGGLE", pattern: "arp" }, { type: "RHYTHM_TOGGLE", pattern: "shaker" },
  { type: "PART_TOGGLE", part: bass }, { type: "LAYER_TOGGLE", layer: "bass" }, { type: "LAYER_TOGGLE", layer: "chords" },
  { type: "PLAY_ONLY", what: { type: "RHYTHM_TOGGLE", pattern: "arp" } },
  { type: "PROGRESSION_TOGGLE", progression: [{ degree: 0, bars: 1 }, { degree: 4, bars: 1 }] },
];

type App = ReturnType<typeof talkToApp>["app"];

/** The app with its clock running and every message it sends on the ledger. */
function band(settings: Parameters<typeof talkToApp>[0] = {}) {
  const { app } = talkToApp({ mode: "play", ...settings });
  const now = () => performance.now();
  const ledger = new NoteLedger(now);
  /** The same without All Notes Off: every note has to be ended by its own note-off. */
  const strict = new NoteLedger(now);
  vi.spyOn(app.synth, "send").mockImplementation((bytes: number[], at?: number) => {
    ledger.send(bytes, at);
    if (bytes[1] !== ALL_NOTES_OFF || (bytes[0] & 0xf0) !== 0xb0) strict.send(bytes, at);
  });
  app.internalClock.start();
  setInterval(() => app.scheduler.tick(), 10); // its worker, which Node hasn't got
  return { app, ledger, strict };
}

const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms);
/** What the app means to hold right now, per channel. */
const meant = ({ engine: { held } }: App) => (["pad", "keys", "bass", "drone"] as const).flatMap((r) => held[r].map((n) => `${channelOf(r)}:${n}`)).sort();
const HOLDING = [0, 1, 2, 3];

afterEach(() => vi.clearAllTimers());

describe("every note that starts also stops", () => {
  it.each(Array.from({ length: 24 }, (_, i) => i + 1))("random playing %i", async (seed) => {
    const r = rng(seed * 7919);
    const pick = <T>(of: readonly T[]) => of[Math.min(of.length - 1, Math.floor(((r() + 1) / 2) * of.length))];
    const { app, ledger, strict } = band({ settings: { quant: seed % 2 ? "none" : "bar", bpm: 60 + ((seed * 5) % 120), swing: seed % 3 ? 0 : 60, chordSigns: pick(["take over", "add", "swap"]) } });
    let panics = 0;
    for (let i = 0; i < 40; i++) {
      const roll = r();
      if (roll > 0.92) app.updateSettings({ meter: pick(METERS) });
      else if (roll > 0.85) app.updateSettings({ tonic: pick(["C", "D", "F#"]), bpm: 60 + Math.round((r() + 1) * 60) });
      else {
        const intent = pick(INTENTS);
        app.runIntent(intent, "test");
        if (intent.type === "STOP_ALL") {
          panics++;
          await pass(PANIC_REPEAT_MS); // the panic repeats itself, and would silence a chord asked for before that
        }
      }
      await pass(pick([5, 40, 200, 700, 2500]));
    }
    expect(ledger.started).toBeGreaterThan(10);

    // What still rings on the channels that hold notes is exactly what the app thinks it holds.
    app.runIntent({ type: "RHYTHM_STOP" }, "test");
    await pass(12_000);
    const rings = () => ledger.sounding().filter((n) => HOLDING.includes(n.channel)).map((n) => `${n.channel}:${n.note}`).sort();
    // A loop hands its next chord over just before the bar: then what sounds follows a moment later.
    if (`${rings()}` !== `${meant(app)}`) await pass(LOOKAHEAD_MS + 10);
    expect(rings()).toEqual(meant(app));

    // Then everything is let go the gentle way, without All Notes Off.
    app.progression.stopAtBar();
    app.runIntent({ type: "CHORD_OFF" }, "test");
    app.stopDrone();
    app.runIntent({ type: "RHYTHM_STOP" }, "test");
    await pass(12_000);
    expect(ledger.sounding()).toEqual([]);
    if (!panics) expect(strict.sounding()).toEqual([]);
  });

  it.each([0, 3, 60, 145, 160])("panic in the middle of everything, then %i ms more", async (ms) => {
    const { app, ledger } = band({ settings: { bpm: 170, quant: "none" } });
    for (const intent of INTENTS.filter((i) => ["SET_CHORD", "DRONE_TOGGLE", "RHYTHM_TOGGLE", "PART_TOGGLE"].includes(i.type))) app.runIntent(intent, "test");
    await pass(4000 + ms);
    expect(ledger.sounding().length).toBeGreaterThan(5);
    app.panic();
    await pass(500);
    expect(ledger.sounding()).toEqual([]);
    const { started } = ledger;
    await pass(5000);
    expect(ledger.started).toBe(started);
  });

  it("over twenty minutes of playing, without anything piling up", async () => {
    const { app, ledger } = band({ settings: { bpm: 120, quant: "bar" } });
    for (const pattern of ["congas", "bassGroove", "arp"] as const) app.runIntent({ type: "RHYTHM_TOGGLE", pattern }, "test");
    const queued = () => Object.values(app.player as unknown as Record<string, unknown>).reduce<number>((n, v) => n + (Array.isArray(v) ? v.length : 0), 0);
    let most = 0;
    for (let i = 0; i < 40; i++) {
      app.runIntent({ type: "SET_CHORD", degree: i % 6 }, "test");
      await pass(30_000);
      most = Math.max(most, queued());
      expect(ledger.sounding().length).toBeLessThan(20);
    }
    expect(most).toBeLessThan(40);
    app.panic();
    await pass(500);
    expect(ledger.sounding()).toEqual([]);
  }, 30_000);
});

it("a recording of hands plays through the whole app, from hands to notes", async () => {
  const { app, ledger } = band({ settings: { quant: "none", tonic: "D", mode: "major" } });
  const r = rng(3);
  const sign = (name: string, open: number, intent: Intent) => ({ id: name, name, intent, variants: [{ id: "v", samples: Array.from({ length: 12 }, () => handFeature(handAt(0.5, 0.5, { open: open + r() * 0.03 }), "Right")) }] });
  const signs = [app.restSign(), sign("One", 1, { type: "SET_CHORD", degree: 0 }), sign("Off", 0.5, { type: "CHORD_OFF" })];
  (app as unknown as { commitSigns: (s: unknown[]) => void }).commitSigns(signs);
  const still = (open: number) => () => ({ dx: 0, dy: 0, open });
  const rec = generateHands({ moves: { One: still(1), Off: still(0.5) }, times: 2, playingSeconds: 5, signs });
  const chords: string[] = [];
  const t0 = performance.now();
  for (const f of rec.frames) {
    await pass(Math.max(0, t0 + f.t - performance.now()));
    (app as unknown as { onHands: (h: unknown, v: unknown, t: number) => void }).onHands(unpackHands(f), { videoWidth: 640, videoHeight: 480 }, t0 + f.t);
    const name = app.engine.currentChord?.name ?? "none";
    if (chords.at(-1) !== name) chords.push(name);
  }
  expect(chords).toEqual(["none", "D", "none"]);
  await pass(500);
  expect(ledger.started).toBe(7);
  expect(ledger.sounding()).toEqual([]);
});
