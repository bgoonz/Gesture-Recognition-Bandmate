import { describe, expect, it } from "vitest";
import { InternalClock } from "../clock/internalClock";
import { PatternPlayer } from "./player";

describe("PatternPlayer", () => {
  it("starts on the next bar, follows the chord and stops on a bar", () => {
    let t = 0;
    const clock = new InternalClock({ bpm: 120, now: () => t });
    clock.start();
    const sent: number[][] = [];
    const p = new PatternPlayer({ out: { send: (b) => void sent.push(b) }, clock, chord: () => ({ rootPc: 7, voicing: [55, 59, 62] }), now: () => t });
    t = 100;
    p.start("bassGroove");
    for (; t < 1840; t += 15) p.tick();
    expect(sent.filter((b) => b[0] === 0x94).length).toBe(0); // nothing before bar 2 (2000 ms)
    for (; t < 3840; t += 15) p.tick();
    const ons = sent.filter((b) => b[0] === 0x94);
    expect(ons.length).toBe(8);
    expect(ons[0][1] % 12).toBe(7); // G root
    p.stop("bassGroove");
    expect(p.isOn("bassGroove")).toBe(false);
    for (; t < 6000; t += 15) p.tick();
    expect(p.pendingChanges().length).toBe(0);
  });
});

describe("PatternPlayer swing and loudness", () => {
  /** The shaker's 16ths in its first bar at 120 BPM (a 16th is 125 ms), from the bar line at 2000 ms. */
  function shaker(change: (p: PatternPlayer) => void, swing = 0, meter: "4/4" | "6/8" = "4/4") {
    let t = 0;
    const clock = new InternalClock({ bpm: 120, now: () => t });
    clock.start();
    const sent: { b: number[]; at: number }[] = [];
    const p = new PatternPlayer({ out: { send: (b, at = t) => void sent.push({ b, at }) }, clock, chord: () => null, now: () => t, swing: () => swing });
    p.setMeter(meter);
    p.start("shaker");
    change(p);
    for (; t < 4200; t += 15) p.tick();
    const first = sent.findIndex((x) => x.b[0] === 0x99);
    return sent.slice(first).map((x) => ({ on: x.b[0] === 0x99, v: x.b[2], at: Math.round(x.at - sent[first].at) }));
  }
  const ons = (notes: ReturnType<typeof shaker>) => notes.filter((x) => x.on);

  it("puts the second half of the beat on the triplet, and the 16ths halfway", () => {
    expect(ons(shaker(() => {}, 100)).slice(0, 5).map((x) => x.at)).toEqual([0, 167, 333, 417, 500]);
    expect(ons(shaker(() => {}, 0)).slice(0, 5).map((x) => x.at)).toEqual([0, 125, 250, 375, 500]);
  });

  it("ends each note before the next one, and sends them in order", () => {
    const at = shaker(() => {}, 100).slice(0, 12).map((x) => x.at);
    expect(at).toEqual([...at].sort((a, b) => a - b));
  });

  it("leaves 6/8 as it is", () => expect(ons(shaker(() => {}, 100, "6/8")).slice(0, 3).map((x) => x.at)).toEqual([0, 125, 250]));

  it("scales a layer, up to the loudest a note can be, and silences it at 0", () => {
    const loudness = (percent: number) => ons(shaker((p) => void (p.levels.percussion = percent))).slice(0, 2).map((x) => x.v);
    expect(loudness(100)).toEqual([100, 45]);
    expect(loudness(50)).toEqual([50, 23]);
    expect(loudness(150)).toEqual([127, 68]);
    expect(loudness(0)).toEqual([]);
  });
});

describe("PatternPlayer time signatures", () => {
  it("switches to 6/8 on the next bar line and plays 12-step bars after it", () => {
    let t = 0;
    const clock = new InternalClock({ bpm: 120, now: () => t });
    clock.start();
    const sent: { b: number[]; at: number }[] = [];
    const p = new PatternPlayer({ out: { send: (b, at = t) => void sent.push({ b, at }) }, clock, chord: () => null, now: () => t });
    p.start("congas");
    for (; t < 2500; t += 15) p.tick(); // bar 2 starts at 2000 ms
    p.setMeter("6/8");
    expect(p.meterChange).toBe("6/8");
    for (; t < 3840; t += 15) p.tick();
    expect(p.currentMeter).toBe("4/4"); // bar 2 runs to 4000 ms in 4/4
    for (; t < 7100; t += 15) p.tick();
    expect(p.currentMeter).toBe("6/8");
    // In 6/8 a bar is 3 beats (1500 ms at 120): the low conga (64) opens bars at 4000, 5500, 7000.
    const lows = sent.filter((x) => x.b[0] === 0x99 && x.b[1] === 64 && x.at >= 4000).map((x) => Math.round(x.at));
    expect(lows.filter((a) => [4000, 5500, 7000].includes(a)).length).toBe(3);
  });
});

describe("PatternPlayer right away", () => {
  it("comes in on the next 16th, in step with the bar, and stops on the next 16th", () => {
    let t = 0;
    const clock = new InternalClock({ bpm: 120, now: () => t });
    clock.start();
    const sent: { b: number[]; at: number }[] = [];
    const p = new PatternPlayer({ out: { send: (b, at = t) => void sent.push({ b, at }) }, clock, chord: () => null, now: () => t, immediate: () => true });
    for (; t < 600; t += 15) p.tick();
    p.start("shaker"); // mid-bar: 600 ms = step 4.8
    for (; t < 1000; t += 15) p.tick();
    const hits = sent.filter((x) => x.b[0] === 0x99).map((x) => Math.round(x.at));
    expect(hits[0]).toBe(750); // the first 16th not yet sent (step 6), not the bar at 2000
    // in step with the bar: step 6 is an off-beat 8th (70), not the pattern's downbeat (100)
    expect(sent.find((x) => Math.round(x.at) === 750)?.b[2]).toBe(70);
    expect(sent.find((x) => Math.round(x.at) === 1000)?.b[2]).toBe(100);
    p.stop("shaker");
    const n = sent.length;
    for (; t < 1500; t += 15) p.tick();
    expect(sent.slice(n).filter((x) => x.b[0] === 0x99).length).toBeLessThanOrEqual(1);
  });
});

describe("PatternPlayer on a busy page", () => {
  /** Congas in 4/4 at 120, with the page stuck for `stuck` ms at a time from the second bar on. */
  const play = (stuck: number, until = 10_000) => {
    let t = 0;
    const clock = new InternalClock({ bpm: 120, now: () => t });
    clock.start();
    const at: number[] = [];
    const p = new PatternPlayer({ out: { send: (b, when = t) => void (b[0] === 0x99 && at.push(Math.round(when))) }, clock, chord: () => null, now: () => t });
    p.tick();
    p.start("congas");
    for (; t < until; t += t < 2000 ? 10 : stuck) p.tick();
    return at.filter((x) => x < until - 1000);
  };

  it("misses no note while the page is stuck for less than the look-ahead", () => {
    expect(play(140)).toEqual(play(10));
  });

  it("carries on after a long stall instead of waiting for the next bar", () => {
    let t = 0;
    const clock = new InternalClock({ bpm: 120, now: () => t });
    clock.start();
    const at: number[] = [];
    const p = new PatternPlayer({ out: { send: (b, when = t) => void (b[0] === 0x99 && at.push(Math.round(when))) }, clock, chord: () => null, now: () => t });
    p.start("shaker");
    for (; t < 2500; t += 10) p.tick();
    t = 4300; // stuck for almost two seconds
    p.tick();
    expect(at.filter((x) => x >= 4300)).toEqual([4375]);
  });

  it("ends a repeated note before it starts again", () => {
    let t = 0;
    const clock = new InternalClock({ bpm: 120, now: () => t });
    clock.start();
    const sent: number[] = [];
    const p = new PatternPlayer({ out: { send: (b) => void (b[1] === 70 && sent.push(b[0])) }, clock, chord: () => null, now: () => t });
    p.start("shaker"); // the same note on every 16th
    for (; t < 4000; t += 10) p.tick();
    expect(sent.length).toBeGreaterThan(20);
    sent.forEach((status, k) => expect(status).toBe(k % 2 ? 0x89 : 0x99));
  });
});
