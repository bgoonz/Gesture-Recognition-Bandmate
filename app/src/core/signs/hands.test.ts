import { describe, expect, it } from "vitest";
import { SignClassifier } from "./classifier";
import { frameHands, type Hand } from "./features";
import { apparentSize, ClosestHand } from "./hands";
import { MotionClassifier } from "./motion/classifier";
import { isTwoHanded, motionFrame, type MotionTake } from "./motion/frames";
import { handAt, rng } from "./motion/testing";
import { phasesFor, RecordingSession } from "./recording";
import { usesBothHands, type Sign } from "./types";

const hand = (x: number, o: Parameters<typeof handAt>[2] & { y?: number } = {}): Hand => frameHands([{ lm: handAt(x, o.y ?? 0.5, o), handedness: "Right" }])[0];
const near = (x = 0.3, o = {}) => hand(x, { size: 0.12, ...o });
const far = (x = 0.7, o = {}) => hand(x, { size: 0.06, open: 0.2, ...o });

describe("the hand closest to the camera", () => {
  it("is the only one that counts", () => {
    const n = near();
    expect(new ClosestHand().pick([far(), n], 0)).toEqual([n]);
    expect(new ClosestHand().pick([], 0)).toEqual([]);
  });
  it("a tilted hand still counts as big", () => {
    const tilted = near(0.3, { roll: 80 });
    expect(apparentSize(tilted.lm)).toBeCloseTo(apparentSize(near().lm), 2);
  });
  it("two hands about as close don't swap back and forth, but a clearly closer one takes over", () => {
    const c = new ClosestHand();
    c.pick([hand(0.3, { size: 0.1 }), hand(0.7, { size: 0.09 })], 0);
    const stays = c.pick([hand(0.3, { size: 0.1 }), hand(0.7, { size: 0.108 })], 33)[0];
    expect(stays.lm[0].x).toBeCloseTo(0.3);
    const moved = c.pick([hand(0.3, { size: 0.1 }), hand(0.7, { size: 0.13 })], 66)[0];
    expect(moved.lm[0].x).toBeCloseTo(0.7);
  });
  it("the hand behind doesn't step in when the close one blurs for a moment, only when it's gone", () => {
    const c = new ClosestHand();
    c.pick([near(), far()], 0);
    expect(c.pick([far()], 100)).toEqual([]);
    expect(c.pick([far()], 400)).toHaveLength(1);
  });
});

/** Two hands, picked together. */
const pair = (openA: number, openB: number, dy = 0) => new ClosestHand().pick([near(0.3, { open: openA, y: 0.5 - dy }), hand(0.6, { size: 0.11, open: openB, y: 0.5 - dy })], 0, true)[0];
const r = rng(4);
const several = (f: () => Hand) => Array.from({ length: 12 }, () => { const h = f(); return h.both ?? h.feature; });
const sign = (id: string, samples: number[][]): Sign => ({ id, name: id, intent: { type: "CHORD_OFF" }, variants: [{ id: "v", samples }] });

describe("both hands as one sign", () => {
  const c = new SignClassifier();
  c.setSigns([sign("one", several(() => near(0.3, { open: 1 + r() * 0.03 }))), sign("two", several(() => pair(1 + r() * 0.03, 0.2)))]);
  it("needs both, and wins over the one-handed sign inside it", () => {
    const both = pair(1, 0.2);
    expect(c.classify(both.feature, both.both).sign?.id).toBe("two");
    expect(c.classify(both.feature).sign?.id).toBe("one");
  });
  it("one-handed signs still work with another hand in view", () => {
    const other = pair(1, 1);
    expect(c.classify(other.feature, other.both).sign?.id).toBe("one");
  });

  it("is recorded with both hands", () => {
    const s = sign("new", []);
    const rec = new RecordingSession(s, s.variants[0], phasesFor(s, "drums"), 0);
    for (let t = 0; !rec.done; t += 33) rec.tick(t, [pair(1, 0.2)]);
    expect(usesBothHands(rec.result()!.variant)).toBe(true);
  });

  it("can move, and then both hands have to", () => {
    const lift = (seed: number, second: boolean): MotionTake => ({
      hand: "Right",
      frames: Array.from({ length: 14 }, (_, i) => {
        const up = (0.3 * i) / 13;
        const wobble = rng(seed + i)() * 0.002;
        return motionFrame(handAt(0.3 + wobble, 0.8 - up, { size: 0.1 }), i * 33, 1, handAt(0.6 - wobble, second ? 0.8 - up : 0.8, { size: 0.09 }));
      }),
    });
    const takes = [1, 2, 3, 4].map((s) => lift(s, true));
    expect(isTwoHanded(takes[0].frames)).toBe(true);
    const m = new MotionClassifier();
    m.setSigns([{ ...sign("lift", []), variants: [{ id: "v", samples: [], takes }] }]);
    expect(m.match(lift(9, true).frames, "Right")?.sign.id).toBe("lift");
    expect(m.match(lift(9, false).frames, "Right")).toBeNull();
    expect(m.match(lift(9, true).frames.map((f) => ({ ...f, other: undefined })), "Right")).toBeNull();
  });
});
