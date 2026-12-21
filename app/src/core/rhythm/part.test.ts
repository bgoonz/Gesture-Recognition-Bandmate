import { describe, expect, it } from "vitest";
import { InternalClock } from "../clock/internalClock";
import { chordScale } from "../music/theory";
import { findKept, parsePart, type Part } from "./part";
import { PatternPlayer } from "./player";

const ctx = { id: "p1", meter: "4/4" as const, request: "give me a funky bass line" };
const bass = (over: object = {}) => parsePart({ kind: "bass", name: "sparse funk", bars: 1, notes: [{ step: 1, tone: 1, length: 2 }, { step: 7, tone: 3 }, { step: 15, tone: 5 }], ...over }, ctx);

describe("parts", () => {
  it("refuses what can't be played, with a reason", () => {
    expect(() => bass({ kind: "vocals" })).toThrow("kind must be");
    expect(() => bass({ notes: [{ step: 17, tone: 1 }] })).toThrow("step in 4/4");
    expect(() => bass({ notes: [{ step: 1 }] })).toThrow("tone");
    expect(() => bass({ kind: "percussion", notes: [{ step: 1, drum: "gong" }] })).toThrow("drum must be");
  });

  it("is in key on every chord", () => {
    expect([0, 2, 4, 7].map((n) => chordScale("major", 1, n))).toEqual([0, 3, 7, 12]); // ii: minor third
    expect([0, 2, 4].map((n) => chordScale("major", 0, n))).toEqual([0, 4, 7]);
  });

  it("starts on the bar, follows the chord and replaces the bass groove", () => {
    let t = 0;
    const clock = new InternalClock({ bpm: 120, now: () => t });
    clock.start();
    const sent: { b: number[]; at: number }[] = [];
    let degree = 0;
    const p = new PatternPlayer({
      out: { send: (b, at = t) => void sent.push({ b, at }) }, clock, now: () => t,
      chord: () => ({ rootPc: degree === 0 ? 0 : 2, voicing: [60, 64, 67], scale: (n) => chordScale("major", degree, n) }),
    });
    const run = (to: number) => { for (; t < to; t += 10) p.tick(); };
    p.start("bassGroove");
    run(2500);
    p.startPart(bass());
    expect(p.isOn("bassGroove")).toBe(false);
    run(5900);
    degree = 1;
    run(7900);
    const on = (from: number, to: number) => sent.filter((x) => x.b[0] === 0x94 && x.at >= from && x.at < to).map((x) => x.b[1]);
    expect(on(4000, 6000)).toEqual([48, 52, 55]); // C E G
    expect(on(6000, 8000)).toEqual([50, 53, 57]); // D F A
    p.stopParts("bass");
    run(8500);
    expect(p.parts()).toEqual([]);
  });
});

describe("kept parts", () => {
  const kept: Part[] = [bass(), { ...bass(), id: "p2", kind: "riff", name: "bright hook", request: "play a happy riff" }];
  it("finds one by what was asked, unless something new is wanted", () => {
    expect(findKept(kept, "give me a funky bass line")?.id).toBe("p1");
    expect(findKept(kept, "play that sparse bass")?.id).toBe("p1");
    expect(findKept(kept, "a happy riff please")?.id).toBe("p2");
    expect(findKept(kept, "a slow bass line")).toBeUndefined();
    expect(findKept(kept, "from scratch, a funky bass line")).toBeUndefined();
    expect(findKept(kept, "make it darker")).toBeUndefined();
  });
});
