import { describe, expect, it } from "vitest";
import { SignClassifier } from "./classifier";
import { handFeature } from "./features";
import { handAt, rng } from "./motion/testing";
import { checkShape, verdictTitle } from "./shapeCheck";
import { finalVerdict, ShowBack } from "./showBack";
import { REST_ID, restSign, type Sign } from "./types";

/** Samples of a hand opened this far, wobbling a little. */
const shape = (open: number, n = 100, wobble = 0.05, seed = 1) => {
  const r = rng(seed);
  return Array.from({ length: n }, () => handFeature(handAt(0.5, 0.5, { open: open + r() * wobble }).map((p) => ({ ...p, x: p.x + r() * 0.001, y: p.y + r() * 0.001 })), "Right"));
};
const sign = (id: string, samples: number[][]): Sign => ({ id, name: id, intent: { type: "NONE" }, variants: [{ id: "v", samples }] });
const check = (signs: Sign[], who = 0) => {
  const c = new SignClassifier();
  c.setSigns(signs);
  return checkShape(signs[who], "v", signs, c)!;
};

describe("Strong, Weak or Clashes", () => {
  it("strong: enough of it, and nothing like it", () => {
    expect(check([sign("Open", shape(1)), sign("Fist", shape(0))]).word).toBe("Strong");
    expect(check([sign("Open", shape(1))]).word).toBe("Strong");
  });

  it("weak: only the first step was recorded", () => {
    expect(check([sign("Open", shape(1, 30)), sign("Fist", shape(0))])).toMatchObject({ word: "Weak", other: null });
  });

  it("clashes: names the sign it looks like, from both sides", () => {
    const signs = [sign("Open", shape(1)), sign("Fist", shape(0)), sign("Nearly open", shape(0.97, 100, 0.05, 7))];
    expect(verdictTitle(check(signs, 0))).toBe("Clashes with Nearly open");
    expect(verdictTitle(check(signs, 2))).toBe("Clashes with Open");
    expect(check(signs, 1).word).toBe("Strong");
  });

  it("clashes: the very same shape, however steadily both were held", () => {
    const steady = Array.from({ length: 100 }, () => shape(1, 1)[0]);
    expect(check([sign("A", steady), sign("B", steady)]).other?.name).toBe("B");
  });

  it("clashes with just playing only when playing really looks like it", () => {
    const rest = (samples: number[][]): Sign => ({ ...restSign(), variants: [{ id: "v1", samples }] });
    expect(check([sign("Open", shape(1)), rest(shape(0.2, 300, 0.2))]).word).toBe("Strong");
    expect(check([sign("Fist", shape(0.1)), rest(shape(0.2, 300, 0.2))]).other?.id).toBe(REST_ID);
  });

  it("nothing recorded: no answer", () => expect(checkShape(sign("x", []), "v", [], new SignClassifier())).toBeNull());
});

describe("now show it to me", () => {
  const show = () => {
    const back = new ShowBack("mine");
    let now = 0;
    const see = (ms: number, sign: string | null, fired: string | null = null, hand = true) => {
      let heard = false;
      for (let t = 0; t < ms; t += 33) heard = back.update((now += 33), { hand, sign, fired }) || heard;
      return heard;
    };
    return { back, see };
  };

  it("a hand still up from the recording doesn't count", () => {
    const { back, see } = show();
    expect(see(3000, "mine", "mine")).toBe(false);
    expect(back.stage).toBe("drop");
    see(500, null, null, false);
    expect(back.stage).toBe("show");
    expect(see(33, "mine", "mine")).toBe(true);
    expect(back.stage).toBe("heard");
    expect(see(33, "mine", "mine")).toBe(true); // again, as often as you like
  });

  it("waits as long as no hand is up, then says what it saw instead", () => {
    const { back, see } = show();
    see(60_000, null, null, false);
    expect(back.stage).toBe("show");
    see(7000, "peace");
    expect(back).toMatchObject({ stage: "missed", mistakenFor: "peace" });
    const strong = { word: "Strong", other: null, advice: [] } as const;
    expect(finalVerdict({ ...strong, advice: [] }, back.stage, { id: "peace", name: "Peace" }).word).toBe("Clashes");
    expect(finalVerdict({ ...strong, advice: [] }, back.stage, null).word).toBe("Weak");
    expect(see(33, "mine", "mine")).toBe(true); // late is fine
    expect(finalVerdict({ ...strong, advice: [] }, back.stage, null).word).toBe("Strong");
  });
});
