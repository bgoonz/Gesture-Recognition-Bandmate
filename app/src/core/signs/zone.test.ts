import { describe, expect, it } from "vitest";
import type { Hand } from "./features";
import { SignZone } from "./zone";

/** A hand with its middle at this height (0 bottom, 1 top). */
const hand = (height: number, x = 0.5): Hand => {
  const lm = Array.from({ length: 21 }, () => ({ x, y: 1 - height, z: 0 }));
  return { lm, handedness: "Right", feature: [], pose: { height, tilt: 0, x }, palm: 0.15, aspect: 1 };
};

describe("signs count only above a line", () => {
  it("a hand below is left out, one above counts", () => {
    const [up, down] = [hand(0.7, 0.3), hand(0.2, 0.7)];
    expect(new SignZone().pick([up, down], 0.5, false, 0)).toEqual([up]);
  });

  it("a hand that is up may waver around the line, but not one coming from below", () => {
    const zone = new SignZone();
    expect(zone.pick([hand(0.47)], 0.5, false, 0)).toHaveLength(0);
    expect(zone.pick([hand(0.55)], 0.5, false, 33)).toHaveLength(1);
    expect(zone.pick([hand(0.47)], 0.5, false, 66)).toHaveLength(1);
    expect(zone.pick([hand(0.4)], 0.5, false, 99)).toHaveLength(0);
  });

  it("while a sign is held, lowering it to turn a knob down keeps counting until it is let go", () => {
    const zone = new SignZone();
    let t = 0;
    for (let h = 0.6; h > 0.2; h -= 0.05) expect(zone.pick([hand(h)], 0.5, true, (t += 33))).toHaveLength(1);
    expect(zone.pick([hand(0.2)], 0.5, false, (t += 33))).toHaveLength(0);
    expect(zone.pick([hand(0.2)], 0.5, true, (t += 400))).toHaveLength(0);
  });
});
