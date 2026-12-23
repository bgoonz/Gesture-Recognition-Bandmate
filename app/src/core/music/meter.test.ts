import { describe, expect, it } from "vitest";
import { PATTERNS, stepsFor } from "../rhythm/player";
import { BarGrid, METER_BEATS, METERS } from "./meter";

describe("BarGrid", () => {
  it("5/8 bars are two and a half quarter notes, tapped long then short", () => {
    const g = new BarGrid("5/8");
    expect([0, 1, 1.5, 2.4, 2.5, 4].map((p) => g.pulseAt(p, 0))).toEqual([
      { index: 0, at: 0 }, { index: 0, at: 0 }, { index: 1, at: 1.5 }, { index: 1, at: 1.5 }, { index: 0, at: 2.5 }, { index: 1, at: 4 },
    ]);
    expect(g.nextBar(2.6, 0)).toBe(5);
    expect([0.1, 1.6, 2.5].map((p) => g.nextPulse(p, 0))).toEqual([1.5, 2.5, 4]);
  });

  it("4/4 is tapped on every beat, counted from where the meter began", () => {
    const g = new BarGrid();
    g.set("4/4", 7.5, 0);
    expect(g.pulseAt(8.6, 0)).toEqual({ index: 1, at: 8.5 });
    expect(g.nextPulse(11, 0)).toBe(11.5);
  });
});

it("every pattern fits inside the bar of every time signature", () => {
  for (const p of Object.values(PATTERNS)) for (const m of METERS) for (const s of stepsFor(p, m)) expect(s.s).toBeLessThan(4 * METER_BEATS[m] * p.bars);
});
