import { describe, expect, it } from "vitest";
import { CHECK_MS, CHECK_TAPS, measureEcho } from "./echo";
import { hitsIn, levelsOf, mix, play, roomNoise, throughRoom, type Played, type SoundName } from "./testing";

const every = (sound: SoundName, gap: number, count: number, from = 0.5, volume = 1): Played[] => Array.from({ length: count }, (_, i) => ({ sound, at: from + i * gap, volume }));
const near = (hits: { time: number }[], played: readonly Played[], ms = 12) => played.filter((p) => hits.some((h) => Math.abs(h.time - p.at) * 1000 <= ms)).length;

/** The app's own sound, and what a sound check says about the room. */
function room(delayMs: number, volume: number) {
  const seconds = CHECK_MS / 1000 + 0.5;
  const drums = (["kick", "snare", "hat", "snare"] as const);
  const taps = CHECK_TAPS.map((t) => 300 + t);
  const own = play(taps.map((t, i) => ({ sound: drums[i % 4], at: t / 1000, volume: 0.5 })), seconds, 5);
  const heard = throughRoom(own, { delayMs, volume });
  return { seconds, taps, own, heard };
}
const checked = (delayMs: number, volume: number) => {
  const { seconds, taps, own, heard } = room(delayMs, volume);
  return measureEcho(levelsOf(mix(heard, roomNoise(seconds)), own), taps);
};

describe("hearing hits", () => {
  it.each(["kick", "snare", "hat", "rimshot", "clap", "tableTap"] as const)("%s: every one, once, at the right moment", (sound) => {
    const played = every(sound, 0.4, 12, 0.5, 0.3);
    const hits = hitsIn(mix(throughRoom(play(played, 6)), roomNoise(6)));
    expect(hits).toHaveLength(12);
    expect(near(hits, played)).toBe(12);
  });

  it("a fast roll: no hit is heard twice, and every accent is heard", () => {
    const played = every("snare", 0.15, 24).map((p, i) => ({ ...p, volume: i % 4 ? 0.15 : 0.6 }));
    const hits = hitsIn(mix(play(played, 5), roomNoise(5)));
    expect(near(hits, played.filter((p) => p.volume === 0.6))).toBe(6);
    expect(near(hits, played)).toBe(hits.length);
  });

  it("silence, hiss, a held note and a slow swell are not hits", () => {
    const n = 48000 * 4;
    const note = Float32Array.from({ length: n }, (_, i) => 0.2 * Math.min(1, i / 24000) * (Math.sin(i * 0.03) + Math.sin(i * 0.0601)));
    expect(hitsIn(roomNoise(4))).toEqual([]);
    expect(hitsIn(roomNoise(4, 0.05))).toEqual([]);
    expect(hitsIn(mix(note, roomNoise(4)))).toEqual([]);
  });
});

describe("the sound check", () => {
  it.each([[25, 0.3], [90, 0.8], [260, 1.5]])("finds a delay of %d ms at volume %d", (delay, volume) => {
    const echo = checked(delay, volume);
    expect(Math.abs(echo.delayMs! - delay)).toBeLessThan(9);
    expect(Math.abs(echo.roundTripMs! - delay)).toBeLessThan(9);
    for (const g of echo.gains.slice(1)) expect(Math.abs(10 * Math.log10(g / volume ** 2))).toBeLessThan(5);
  });

  it("with headphones it hears nothing", () => {
    const echo = checked(50, 0);
    expect(echo.roundTripMs).toBeNull();
    expect(Math.max(...echo.gains)).toBeLessThan(0.01);
  });

  it("a busy computer that drops part of the sound: never says it hears nothing", () => {
    const { seconds, taps, own, heard } = room(60, 0.6);
    const levels = levelsOf(mix(heard, roomNoise(seconds)), own);
    // Everything after a dropout comes later, and differently for the two sounds.
    const late = levels.map((l, i) => ({ at: l.at + (i > 200 ? 64 : 0), mic: levels[Math.max(0, i - (i > 300 ? 40 : 0))].mic, own: l.own }));
    const echo = measureEcho(late, taps);
    expect(Math.min(...echo.gains.slice(1))).toBeGreaterThan(0.1);
  });

  it("a clap in the middle doesn't upset it", () => {
    const { seconds, taps, own, heard } = room(60, 0.6);
    const clap = play([{ sound: "clap", at: 0.9 }], seconds);
    const echo = measureEcho(levelsOf(mix(heard, clap, roomNoise(seconds)), own), taps);
    expect(Math.abs(echo.delayMs! - 60)).toBeLessThan(9);
  });

  it("Logic's sound: how late and how loud, without hearing it directly", () => {
    const { seconds, taps, own, heard } = room(40, 0.6);
    const echo = measureEcho(levelsOf(mix(heard, roomNoise(seconds)), new Float32Array(own.length)), taps);
    expect(Math.abs(echo.roundTripMs! - 40)).toBeLessThan(9);
    expect(echo.floor[2]).toBeGreaterThan(0);
    expect(hitsIn(mix(heard, roomNoise(seconds)), { echo })).toEqual([]);
  });
});

describe("the app's own sound", () => {
  const beat: Played[] = Array.from({ length: 32 }, (_, i) => ({ sound: i % 8 === 0 ? "kick" : i % 8 === 4 ? "snare" : "hat", at: 0.5 + i * 0.25, volume: 0.5 } as Played));
  const own = play(beat, 9, 11);

  it.each([[25, 0.3], [90, 1], [260, 2]])("never counts as a hit (delay %d ms, volume %d)", (delayMs, volume) => {
    expect(hitsIn(mix(throughRoom(own, { delayMs, volume }), roomNoise(9)), { own, echo: checked(delayMs, volume) })).toEqual([]);
  });

  it("before any sound check nothing slips through either", () => {
    expect(hitsIn(mix(throughRoom(own, { delayMs: 90, volume: 0.9 }), roomNoise(9)), { own })).toEqual([]);
  });

  it("claps over it are still heard", () => {
    const claps = every("clap", 0.6, 12, 0.63, 0.8);
    const hits = hitsIn(mix(throughRoom(own, { delayMs: 60, volume: 0.4 }), play(claps, 9), roomNoise(9)), { own, echo: checked(60, 0.4) });
    expect(near(hits, claps)).toBeGreaterThanOrEqual(10);
    expect(hits.length).toBeLessThanOrEqual(12);
  });

  it("claps right on its beats are still heard", () => {
    const claps = every("clap", 0.5, 14, 0.565, 0.8);
    const hits = hitsIn(mix(throughRoom(own, { delayMs: 60, volume: 0.4 }), play(claps, 9), roomNoise(9)), { own, echo: checked(60, 0.4) });
    expect(near(hits, claps, 15)).toBeGreaterThanOrEqual(11);
  });

  it("a busy computer let the sound slip by 30 ms: at most one slips through", () => {
    const hits = hitsIn(mix(throughRoom(own, { delayMs: 90, volume: 0.4 }), roomNoise(9)), { own, echo: checked(60, 0.4) });
    expect(hits.length).toBeLessThanOrEqual(1);
  });

  it("speakers turned up four times since the check: still not hits", () => {
    const hits = hitsIn(mix(throughRoom(own, { delayMs: 60, volume: 1.6 }), roomNoise(9)), { own, echo: checked(60, 0.4) });
    expect(hits.length).toBeLessThanOrEqual(1);
  });
});
