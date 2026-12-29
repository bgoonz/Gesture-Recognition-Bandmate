import { describe, expect, it } from "vitest";
import { InternalClock } from "../clock/internalClock";
import { TempoFollower } from "./tempoFollower";
import { random } from "./testing";

/** Plays hits (times in ms) to a follower and samples the clock. */
function follow(hits: number[], { bpm = 90, playing = false, pulse = 1 as number | null, until = 0 } = {}) {
  let t = 0;
  const clock = new InternalClock({ bpm, now: () => t });
  clock.start();
  const shown: number[] = [];
  const f = new TempoFollower({ clock, playing: () => playing, pulse: () => pulse, onTempo: (b) => shown.push(b) });
  const errors: number[] = [];
  const positions: number[] = [];
  const due = [...hits];
  const end = until || hits[hits.length - 1] + 100;
  for (t = 0; t <= end; t += 10) {
    f.tick(t);
    while (due.length && due[0] + 35 <= t) { // heard a little later than played
      const at = due.shift()!;
      const pos = clock.position(at);
      errors.push((pos - Math.round(pos * 2) / 2) * clock.beatMs);
      f.hit(at);
    }
    positions.push(clock.position(t));
  }
  return { f, clock, shown, errors, positions, epoch: clock.epoch };
}

const steady = (bpm: number, count: number, from = 1000, jitter = 0, seed = 1) => {
  const next = random(seed);
  return Array.from({ length: count }, (_, i) => from + (i * 60000) / bpm + (next() * 2 - 1) * jitter);
};
const worst = (xs: number[]) => Math.max(...xs.map(Math.abs));

describe("a count-in", () => {
  it.each([60, 84, 120, 170])("four claps at %d set the tempo and where beat 1 is", (bpm) => {
    const hits = steady(bpm, 4);
    const { clock, epoch } = follow(hits);
    expect(clock.bpm).toBeCloseTo(bpm, 0);
    expect(clock.timeAt(4)).toBeCloseTo(hits[0] + (4 * 60000) / bpm, -1);
    expect(epoch).toBe(2);
  });

  it("not while something is playing, and not from uneven claps", () => {
    expect(follow(steady(120, 4), { playing: true }).epoch).toBe(1);
    expect(follow([1000, 1500, 2300, 2500]).epoch).toBe(1);
  });

  it("in 6/8 the claps are dotted quarters", () => expect(follow(steady(80, 4), { pulse: 1.5 }).clock.bpm).toBeCloseTo(120, 0));
});

describe("following", () => {
  it("a steady but human drummer: close to every beat, and the tempo barely moves", () => {
    const { f, errors } = follow(steady(100, 64, 1000, 18), { bpm: 90 });
    expect(Math.abs(f.bpm - 100)).toBeLessThan(2);
    expect(worst(errors.slice(8))).toBeLessThan(45);
  });

  it("speeding up from 90 to 112 over 16 bars", () => {
    const hits = [2000];
    for (let i = 0; i < 64; i++) hits.push(hits[i] + 60000 / (90 + (22 * i) / 64));
    const { f, errors } = follow(hits, { playing: true, bpm: 90 });
    expect(Math.abs(f.bpm - 112)).toBeLessThan(3);
    expect(worst(errors.slice(8))).toBeLessThan(60); // well under half a 16th
  });

  it("a sudden change while playing is found again", () => {
    const first = steady(100, 16);
    const { f, errors } = follow([...first, ...steady(118, 24, first[15] + 60000 / 118)], { playing: true, bpm: 100 });
    expect(Math.abs(f.bpm - 118)).toBeLessThan(2);
    expect(worst(errors.slice(-8))).toBeLessThan(35);
  });

  it("hits on every eighth, sixteenths in between, and stray ones", () => {
    const next = random(3);
    const hits = steady(100, 64).flatMap((t, i) => [t, t + 300, ...(i % 4 === 3 ? [t + 150, t + 450] : []), ...(next() < 0.15 ? [t + 210] : [])]);
    const { f, errors } = follow(hits, { playing: true, bpm: 100 });
    expect(Math.abs(f.bpm - 100)).toBeLessThan(1.5);
    expect(errors.length).toBeGreaterThan(100);
  });

  it("beats never jump or run backwards, and the clock isn't restarted, while playing", () => {
    const { positions, epoch } = follow(steady(108, 40, 1130, 25), { playing: true, bpm: 100 });
    expect(epoch).toBe(1);
    const steps = positions.slice(1).map((p, i) => p - positions[i]);
    expect(Math.min(...steps)).toBeGreaterThan(0);
    expect(Math.max(...steps)).toBeLessThan((10 / 60000) * 108 * 1.35);
  });

  it("when the drummer stops, the tempo stays", () => {
    const hits = steady(100, 24, 1000, 15);
    const { f, clock } = follow(hits, { playing: true, bpm: 96, until: 60000 });
    expect(clock.bpm).toBeCloseTo(f.bpm, 5);
    expect(Math.abs(clock.bpm - 100)).toBeLessThan(2);
    expect(f.state(60000)).toBe("holding");
  });

  it("random noise leaves the tempo about where it was", () => {
    const next = random(9);
    const hits = [1000];
    for (let i = 0; i < 80; i++) hits.push(hits[i] + 120 + next() * 900);
    expect(Math.abs(follow(hits, { playing: true, bpm: 100 }).f.bpm - 100)).toBeLessThan(6);
  });

  it("a drummer who listens to the app doesn't drag it along", () => {
    let t = 0;
    const clock = new InternalClock({ bpm: 100, now: () => t });
    clock.start();
    const f = new TempoFollower({ clock, playing: () => true, pulse: () => 1, onTempo: () => {} });
    const next = random(5);
    // Plays 15 ms after each beat they hear, give or take.
    for (let beat = 1; beat < 200; beat++) {
      const at = clock.timeAt(beat) + 15 + (next() * 2 - 1) * 15;
      t = at + 35;
      f.hit(at);
      t = at + 300;
      f.tick(t);
    }
    expect(Math.abs(f.bpm - 100)).toBeLessThan(6);
  });
});
