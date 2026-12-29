import { describe, expect, it } from "vitest";
import { BarGrid, type Meter } from "./meter";
import { NAMED_PROGRESSIONS, parseProgression, pickProgression, ProgressionPlayer, type LoopChord } from "./progression";

/** 60 bpm: one beat is 1000 ms. */
function setup(meter: Meter = "4/4") {
  const s = { t: 0, epoch: 0, start: 0 };
  const bars = new BarGrid(meter);
  const clock = {
    running: true, beatsPerBar: 4, bpm: 60,
    get epoch() { return s.epoch; },
    position: (t = s.t) => (t - s.start) / 1000,
    timeAt: (p: number) => s.start + p * 1000,
  };
  const played: [number | string | null, number][] = []; // a degree, or a named chord as "7 major"
  const show = (c: LoopChord | null) => (c && ("degree" in c ? c.degree : "root" in c ? `${c.root} ${c.quality}` : c.notes.join(" ")));
  const p = new ProgressionPlayer({ clock, bars, play: (d, at) => played.push([show(d), at]), now: () => s.t });
  const runTo = (end: number) => {
    for (; s.t <= end; s.t += 10) p.tick();
  };
  return { s, bars, p, played, runTo };
}
const steps = (...d: number[]) => d.map((degree) => ({ degree, bars: 1 }));

describe("ProgressionPlayer", () => {
  it("changes chord on every bar line and loops", () => {
    const { p, played, runTo } = setup();
    runTo(1000);
    p.start(steps(0, 3, 4));
    expect(p.pending).toBe("starts");
    runTo(17000);
    expect(played).toEqual([[0, 4000], [3, 8000], [4, 12000], [0, 16000]]);
    expect(p.pending).toBeNull();
  });

  it("holds a chord for its bars, and says what comes next only when it's next", () => {
    const { p, played, runTo } = setup();
    p.start([{ degree: 0, bars: 2 }, { degree: 4, bars: 1 }]);
    runTo(5000);
    expect(p.upcoming).toBeNull();
    runTo(9000);
    expect(p.upcoming).toMatchObject({ degree: 4 });
    runTo(17000);
    expect(played).toEqual([[0, 4000], [4, 12000], [0, 16000]]);
  });

  it("uses 6/8 bars, and follows a change of time signature on a bar line", () => {
    const { p, bars, played, runTo } = setup("6/8");
    p.start(steps(0, 3));
    runTo(6000); // bars at 3 and 6
    bars.set("4/4", 6, 0);
    runTo(15000);
    expect(played).toEqual([[0, 3000], [3, 6000], [0, 10000], [3, 14000]]);
  });

  it("stops with chords off at the bar; release leaves the chord alone", () => {
    const { p, played, runTo } = setup();
    p.start(steps(0, 3));
    runTo(5000);
    p.stopAtBar();
    expect(p.current).toBeNull();
    runTo(20000);
    expect(played).toEqual([[0, 4000], [null, 8000]]);
    p.start(steps(1));
    p.release();
    runTo(30000);
    expect(played).toHaveLength(2);
  });

  it("a new progression replaces the old one at the next bar", () => {
    const { p, played, runTo } = setup();
    p.start(steps(0, 3));
    runTo(5000);
    p.start(steps(5, 4));
    runTo(13000);
    expect(played).toEqual([[0, 4000], [5, 8000], [4, 12000]]);
  });

  it("carries on when the DAW's clock takes over", () => {
    const { s, p, played, runTo } = setup();
    p.start(steps(0, 3));
    runTo(5000);
    s.epoch = 1;
    s.start = 5500;
    s.t = 5500;
    runTo(10000);
    expect(played).toEqual([[0, 4000], [3, 9500]]);
  });
});

describe("progressions", () => {
  it("checks what the AI sends", () => {
    expect(parseProgression([{ degree: 1 }, { degree: 4, bars: 2 }])).toEqual([{ degree: 0, bars: 1 }, { degree: 3, bars: 2 }]);
    for (const bad of [[], "145", [{ degree: 8 }], [{ degree: 1, bars: 0.5 }], [null]]) expect(() => parseProgression(bad)).toThrow();
  });
  it("picks a different one when one is playing; the blues is 12 bars", () => {
    const first = pickProgression("major", null);
    expect(pickProgression("major", first)).not.toEqual(first);
    expect(NAMED_PROGRESSIONS.blues.major.reduce((n, s) => n + s.bars, 0)).toBe(12);
  });
});

describe("editing the loop while it plays", () => {
  it("appends, swaps and removes chords without losing its place", () => {
    const { p, played, runTo } = setup();
    p.start(steps(0, 3));
    runTo(5000);
    p.append({ degree: 4, bars: 1 });
    runTo(13000); // 0 at 4 s, 3 at 8 s, the new 4 at 12 s
    p.replaceCurrent({ degree: 5 });
    runTo(29000); // 0, 3, 5 again
    expect(played.map(([d]) => d)).toEqual([0, 3, 4, 0, 3, 5, 0]);
    p.removeLast();
    expect(p.current).toEqual(steps(0, 3));
  });

  it("takes chords by name alongside the key's own", () => {
    const { p, played, runTo } = setup();
    p.start(steps(0));
    runTo(5000);
    p.append({ root: 7, quality: "major", bars: 1 });
    expect(p.upcoming).toMatchObject({ root: 7, quality: "major" });
    runTo(9000); // G at 8 s
    p.replaceCurrent({ root: 7, quality: "minor" });
    runTo(17000);
    expect(played.map(([d]) => d)).toEqual([0, "7 major", 0, "7 minor"]);
  });
});
