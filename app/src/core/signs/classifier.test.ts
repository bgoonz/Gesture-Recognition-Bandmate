import { describe, expect, it } from "vitest";
import { SignClassifier } from "./classifier";
import { handFeature } from "./features";
import { GestureGate } from "./gate";
import { REST_ID, type Landmark, type Sign } from "./types";

// A synthetic hand: wrist at the origin, palm up, five fingers either extended or curled.
function hand(extended: boolean[], { tilt = 0, x = 0.5, y = 0.6, size = 0.15, jitter = 0 } = {}): Landmark[] {
  const pts: [number, number][] = [[0, 0]];
  const bases = [-0.6, -0.3, 0, 0.3, 0.6];
  extended.forEach((ext, f) => {
    for (let j = 1; j <= 4; j++) {
      const reach = ext ? 0.6 + j * 0.3 : 0.6 + (j <= 2 ? j * 0.15 : 0.3 - (j - 2) * 0.2);
      pts.push([bases[f] * (f === 0 ? 1 + j * 0.2 : 1), -reach * (f === 0 ? 0.6 : 1)]);
    }
  });
  const a = (tilt * Math.PI) / 180;
  return pts.map(([px, py], i) => {
    const n = jitter ? Math.sin(i * 7.3) * jitter : 0;
    return { x: x + (px * Math.cos(a) - py * Math.sin(a)) * size + n, y: y + (px * Math.sin(a) + py * Math.cos(a)) * size + n, z: 0 };
  });
}

const sign = (id: string, samples: number[][]): Sign => ({ id, name: id, intent: { type: "CHORD_OFF" }, variants: [{ id: "v", samples }] });
const reps = (ext: boolean[]) => [0, 1, 2, 3, 4, 5].map((k) => handFeature(hand(ext, { jitter: 0.002 * k }), "Right"));
const open = [true, true, true, true, true];
const fist = [false, false, false, false, false];

describe("SignClassifier", () => {
  const c = new SignClassifier();
  c.setSigns([sign("open", reps(open)), sign("fist", reps(fist))]);

  it("matches regardless of position, size, tilt and hand", () => {
    expect(c.classify(handFeature(hand(open, { x: 0.2, size: 0.3, tilt: 35 }), "Right")).sign?.id).toBe("open");
    const left = hand(open).map((p) => ({ ...p, x: 1 - p.x })); // a left hand is the mirror image
    expect(c.classify(handFeature(left, "Left")).sign?.id).toBe("open");
    expect(c.classify(handFeature(hand(fist, { y: 0.3 }), "Right")).sign?.id).toBe("fist");
  });

  it("rejects shapes between signs, and never fires the rest sign", () => {
    expect(c.classify(handFeature(hand([true, true, true, false, false]), "Right")).sign).toBeNull();
    const r = new SignClassifier();
    r.setSigns([sign(REST_ID, reps(fist)), sign("open", reps(open))]);
    const m = r.classify(handFeature(hand(fist), "Right"));
    expect(m.sign).toBeNull();
    expect(m.rest).toBe(true);
  });
});

describe("GestureGate", () => {
  it("fires once after the hold, and again only after leaving", () => {
    const g = new GestureGate({ dwellMs: 200, cooldownMs: 0, releaseMs: 300 });
    expect(g.update("a", 0).fired).toBeNull();
    expect(g.update("a", 250).fired).toBe("a");
    expect(g.update("a", 400).fired).toBeNull();
    g.update(null, 500);
    g.update(null, 900);
    g.update("a", 1000);
    expect(g.update("a", 1250).fired).toBe("a");
  });

  it("doesn't restart the hold for a frame or two that isn't recognized", () => {
    const g = new GestureGate({ dwellMs: 200, cooldownMs: 0, releaseMs: 300 });
    g.update("a", 0);
    g.update("a", 100);
    expect(g.update(null, 133).candidate).toBe("a");
    expect(g.update("a", 166).fired).toBeNull();
    expect(g.update("a", 200).fired).toBe("a");
  });

  it("restarts the hold after a longer gap, or for another sign", () => {
    const g = new GestureGate({ dwellMs: 200, cooldownMs: 0, releaseMs: 300 });
    g.update("a", 0);
    g.update(null, 100);
    g.update(null, 250);
    g.update("a", 260);
    expect(g.update("a", 300).fired).toBeNull();
    expect(g.update("b", 320).fired).toBeNull();
    expect(g.update("b", 500).fired).toBeNull();
    expect(g.update("b", 520).fired).toBe("b");
  });
});
