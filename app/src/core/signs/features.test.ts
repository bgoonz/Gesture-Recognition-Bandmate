import { describe, expect, it } from "vitest";
import { frameHands, handFeature, handPose, type HandReading } from "./features";
import type { Landmark } from "./types";

// 21 points: wrist at the bottom, middle knuckle (index 9) straight above it.
const upright = (x = 0.5, y = 0.8): Landmark[] => Array.from({ length: 21 }, (_, i) => ({ x, y: y - (i === 9 ? 0.2 : i * 0.005), z: 0 }));

describe("frameHands", () => {
  it("turns each reading into a hand with its feature and pose", () => {
    const readings: HandReading[] = [
      { lm: upright(0.3), handedness: "Right" },
      { lm: upright(0.7), handedness: "Left" },
    ];
    const hands = frameHands(readings, 16 / 9);
    expect(hands.length).toBe(2);
    expect(hands[0].feature).toEqual(handFeature(readings[0].lm, "Right", 16 / 9));
    expect(hands[1].pose).toEqual(handPose(readings[1].lm, 16 / 9));
    expect(hands[0].lm).toBe(readings[0].lm);
    expect(hands[0].palm).toBeGreaterThan(0);
  });

  it("returns no hands for an empty frame", () => {
    expect(frameHands([])).toEqual([]);
  });
});
