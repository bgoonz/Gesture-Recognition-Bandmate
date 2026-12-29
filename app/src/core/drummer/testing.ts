// For tests: made-up drums, claps and table taps, played in a made-up room.
import { BandLevels, BLOCK } from "./bands";
import type { Levels } from "./echo";
import { HitDetector, type Hit } from "./hitDetector";
import type { Echo } from "./echo";

export const RATE = 48000;

/** Repeatable random numbers, 0 to 1. */
export function random(seed: number) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Sound = (t: number, noise: number, hz: number) => number;
const tone = (hz: number, t: number) => Math.sin(2 * Math.PI * hz * t);
/** `hz` varies a little from hit to hit. */
const SOUNDS = {
  kick: (t, n, v) => tone(55 * v + 60 * v * Math.exp(-t / 0.02), t) * Math.exp(-t / 0.11) + n * 0.15 * Math.exp(-t / 0.004),
  snare: (t, n, v) => 0.5 * tone(190 * v, t) * Math.exp(-t / 0.06) + 0.7 * n * Math.exp(-t / 0.07),
  hat: (t, n) => 0.4 * n * Math.exp(-t / 0.03),
  rimshot: (t, n, v) => (0.6 * tone(480 * v, t) + 0.8 * tone(1720 * v, t)) * Math.exp(-t / 0.018) + 0.25 * n * Math.exp(-t / 0.004),
  clap: (t, n) => n * [0, 0.009, 0.019].reduce((s, d) => s + (t >= d ? Math.exp(-(t - d) / (d ? 0.02 : 0.004)) : 0), 0) * 0.6,
  tableTap: (t, n, v) => (0.8 * tone(160 * v, t) + 0.5 * tone(420 * v, t)) * Math.exp(-t / 0.022) + 0.2 * n * Math.exp(-t / 0.002),
} satisfies Record<string, Sound>;
export type SoundName = keyof typeof SOUNDS;

export interface Played {
  sound: SoundName;
  /** Seconds. */
  at: number;
  volume?: number;
}

/** Hats and claps are mostly high: noise with its low end taken out. */
const BRIGHT: Partial<Record<SoundName, number>> = { hat: 0.95, clap: 0.6 };

export function play(played: readonly Played[], seconds: number, seed = 1): Float32Array {
  const next = random(seed);
  const out = new Float32Array(Math.ceil(seconds * RATE));
  for (const { sound, at, volume = 1 } of played) {
    const start = Math.round(at * RATE);
    const vary = 0.96 + 0.08 * next();
    const loud = volume * (0.85 + 0.3 * next());
    let last = 0;
    for (let i = 0; i < 0.5 * RATE && start + i < out.length; i++) {
      const raw = next() * 2 - 1;
      const noise = raw - (BRIGHT[sound] ?? 0) * last;
      last = raw;
      out[start + i] += loud * SOUNDS[sound](i / RATE, noise, vary);
    }
  }
  return out;
}

/** What the microphone gets of a sound: later, quieter, with a few reflections. */
export function throughRoom(sound: Float32Array, { delayMs = 0, volume = 1 } = {}): Float32Array {
  const out = new Float32Array(sound.length);
  for (const [ms, gain] of [[0, 1], [7, 0.35], [13, 0.25], [23, 0.18], [41, 0.1], [67, 0.05]]) {
    const late = Math.round(((delayMs + ms) / 1000) * RATE);
    for (let i = late; i < out.length; i++) out[i] += sound[i - late] * gain * volume;
  }
  return out;
}

export function mix(...sounds: Float32Array[]): Float32Array {
  const out = new Float32Array(Math.max(...sounds.map((s) => s.length)));
  sounds.forEach((s) => s.forEach((v, i) => (out[i] += v)));
  return out;
}

export function roomNoise(seconds: number, volume = 0.001, seed = 7): Float32Array {
  const next = random(seed);
  return Float32Array.from({ length: Math.ceil(seconds * RATE) }, () => (next() * 2 - 1) * volume);
}

export function levelsOf(mic: Float32Array, own: Float32Array = new Float32Array(mic.length), rate = RATE): Levels[] {
  const [m, o] = [new BandLevels(rate), new BandLevels(rate)];
  const out: Levels[] = [];
  for (let i = 0; i + BLOCK <= mic.length; i += BLOCK) {
    m.update(mic.subarray(i, i + BLOCK));
    o.update(own.subarray(i, i + BLOCK));
    out.push({ at: (i / rate) * 1000, mic: m.levels.slice(), own: o.levels.slice() });
  }
  return out;
}

export function hitsIn(mic: Float32Array, { own, echo, rate = RATE }: { own?: Float32Array; echo?: Echo; rate?: number } = {}): Hit[] {
  const detector = new HitDetector(rate);
  if (echo) detector.setEcho(echo);
  return levelsOf(mic, own, rate).flatMap((l) => detector.update(l.mic, l.own) ?? []);
}
