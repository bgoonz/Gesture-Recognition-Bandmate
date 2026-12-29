import { describe, expect, it } from "vitest";
import { layerFor, nearestNote, soundStart, type Layer } from "./recordings";

describe("recordings", () => {
  const soft: Layer<string> = { velocity: 0.3, level: 0.3, takes: ["soft"] };
  const hard: Layer<string> = { velocity: 0.9, level: 0.9, takes: ["hard"] };

  it("plays the layer nearest in velocity, exactly as loud as asked", () => {
    expect(layerFor([soft, hard], 0.3)).toEqual({ layer: soft, gain: 1 });
    expect(layerFor([soft, hard], 0.9)).toEqual({ layer: hard, gain: 1 });
    expect(layerFor([soft, hard], 0.45).layer).toBe(soft);
    expect(layerFor([soft, hard], 0.45).gain).toBeCloseTo(1.5);
    expect(layerFor([soft], 1).layer).toBe(soft);
  });

  it("finds the recorded note nearest in pitch", () => {
    expect(nearestNote([26, 29, 32], 30)).toBe(29);
    expect(nearestNote([26, 29, 32], 60)).toBe(32);
    expect(nearestNote([26, 29, 32], 1)).toBe(26);
  });

  it("skips the silence before the sound, but not the sound", () => {
    const samples = new Float32Array(2000);
    samples.fill(0.5, 1000);
    expect(soundStart(samples, 1000)).toBeCloseTo(0.999);
    expect(soundStart(new Float32Array(100).fill(0.5), 1000)).toBe(0);
    expect(soundStart(new Float32Array(100), 1000)).toBe(0);
  });
});
