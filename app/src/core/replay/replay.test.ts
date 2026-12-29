import { describe, expect, it } from "vitest";
import { CIRCLE, OPEN_UP, SWIPE_OUT, SWIPE_UP, take, type Path } from "../signs/motion/testing";
import { handFeature } from "../signs/features";
import { handAt, rng } from "../signs/motion/testing";
import { restSign, type Sign } from "../signs/types";
import { generateHands } from "./generated";
import { packHands, parseHands, unpackHands } from "./handsFile";
import { checkHands, describeReport, totalFalse, totalHits } from "./replay";
import { testSeconds } from "./session";

const moving = (name: string, path: Path): Sign => ({ id: name, name, intent: { type: "NONE" }, variants: [{ id: "v", samples: [], takes: Array.from({ length: 6 }, (_, i) => take(path, { ms: 420 + 20 * (i % 3), seed: i + 1 })) }] });
const holding = (name: string, open: number): Sign => {
  const r = rng(4);
  return { id: name, name, intent: { type: "NONE" }, variants: [{ id: "v", samples: Array.from({ length: 12 }, () => handFeature(handAt(0.5, 0.5, { open: open + r() * 0.03 }), "Right")) }] };
};
const still = (open: number): Path => () => ({ dx: 0, dy: 0, open });

describe("a test of the player's own signs", () => {
  it("counts every sign made as asked, and nothing else", () => {
    const rec = generateHands({ moves: { Swipe: SWIPE_OUT, Half: still(0.5) }, times: 5, playingSeconds: 10, signs: [restSign(), moving("Swipe", SWIPE_OUT), holding("Half", 0.5)] });
    const r = checkHands(rec);
    expect(r.signs.map((s) => [s.name, s.hits, s.asked, s.learnedFrom])).toEqual([["Swipe", 5, 5, 0], ["Half", 5, 5, 0]]);
    expect(totalFalse(r)).toBe(0);
    expect(r.playingSeconds).toBeCloseTo(10, 0);
    expect(r.fps).toBeCloseTo(30, 0);
  });

  it("counts misses, when another move is made than the one asked for", () => {
    const rec = generateHands({ moves: { Swipe: SWIPE_UP }, times: 4, playingSeconds: 0, signs: [restSign(), moving("Swipe", SWIPE_OUT)] });
    expect(checkHands(rec).signs[0]).toMatchObject({ hits: 0, asked: 4, mistakenFor: {} });
  });

  it("names the sign that fired instead", () => {
    const rec = generateHands({ moves: { Swipe: CIRCLE }, times: 4, playingSeconds: 0, signs: [restSign(), moving("Swipe", SWIPE_OUT), moving("Circle", CIRCLE)] });
    expect(checkHands(rec).signs[0]).toMatchObject({ hits: 0, mistakenFor: { Circle: 4 } });
  });

  it("counts what playing sets off", () => {
    const rec = generateHands({ moves: {}, times: 0, playingSeconds: 20, habit: SWIPE_OUT, signs: [restSign(), moving("Swipe", SWIPE_OUT)] });
    const r = checkHands(rec);
    expect(r.falseTriggers).toHaveLength(5);
    expect(r.falseTriggers.every((f) => f.name === "Swipe" && f.during === "playing")).toBe(true);
    expect(describeReport(r).join("\n")).toMatch(/5 false triggers \(Swipe ×5\)/);
  });

  it("says how often the camera lost the hand", () => {
    const rec = generateHands({ moves: { Swipe: SWIPE_OUT }, times: 4, playingSeconds: 0, lost: 0.3, signs: [restSign(), moving("Swipe", SWIPE_OUT)] });
    expect(checkHands(rec).signs[0].handLost).toBeCloseTo(0.3, 0);
    expect(describeReport(checkHands(rec))[0]).toMatch(/hand out of view/);
  });
});

describe("a test of signs nobody has taught yet", () => {
  const rec = generateHands({ moves: { Swipe: SWIPE_OUT, Circle: CIRCLE, Open: OPEN_UP }, times: 10, playingSeconds: 20 });

  it("learns each from some of its times and counts only the others", () => {
    const r = checkHands(rec);
    expect(r.signs.every((s) => s.learnedFrom === 5 && s.asked === 5)).toBe(true);
    expect(totalHits(r)).toBeGreaterThanOrEqual(14);
    expect(r.playingSeconds).toBeCloseTo(10, 0);
    expect(r.falseTriggers.filter((f) => f.during === "playing")).toEqual([]);
  });

  it("can try fewer", () => expect(checkHands(rec, { learn: 3 }).signs[0]).toMatchObject({ learnedFrom: 3, asked: 7 }));
});

it("counts the shape a movement ends on as part of the movement", () => {
  // The swipe ends on an open hand, which is a sign too.
  const rec = generateHands({ moves: { Swipe: SWIPE_OUT }, times: 3, playingSeconds: 0, signs: [restSign(), moving("Swipe", SWIPE_OUT), holding("Palm", 1)] });
  expect(checkHands(rec).signs[0]).toMatchObject({ hits: 3, mistakenFor: {} });
});

describe("the file", () => {
  const rec = generateHands({ moves: { Swipe: SWIPE_OUT }, times: 2, playingSeconds: 5 });

  it("comes back the same, and holds nothing but hands, prompts and signs", () => {
    expect(parseHands(JSON.parse(JSON.stringify(rec))).frames).toEqual(rec.frames);
    expect(Object.keys(rec).sort()).toEqual(["camera", "cues", "frames", "kind", "playing", "recordedAt", "settings", "signs", "version"]);
  });

  it("keeps points to a ten-thousandth of the picture", () => {
    const lm = handAt(0.123456, 0.654321);
    const [back] = unpackHands(packHands(5, [{ lm, handedness: "Left" }]));
    expect(back.handedness).toBe("Left");
    back.lm.forEach((p, i) => expect(Math.abs(p.x - lm[i].x)).toBeLessThan(0.0001));
  });

  it("refuses anything else, and says why", () => {
    expect(() => parseHands({ signs: [] })).toThrow("not a recording of hands");
    expect(() => parseHands({ ...rec, version: 2 })).toThrow(/newer version/);
    expect(() => parseHands({ ...rec, frames: [{ t: 0, hands: [{ side: "Left", lm: [1] }] }] })).toThrow("damaged");
  });
});

it("tells beforehand how long a test takes", () => expect(testSeconds({ names: ["a", "b"], times: 10, playingSeconds: 60 })).toBe(162));
