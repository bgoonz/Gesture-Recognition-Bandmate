import { describe, expect, it } from "vitest";
import { bassNote, diatonicChord, noteName, voiceLead } from "./theory";

describe("theory", () => {
  it("builds diatonic chords", () => {
    expect(diatonicChord("D", "major", 0).name).toBe("D");
    expect(diatonicChord("D", "major", 1).name).toBe("Em");
    expect(diatonicChord("D", "major", 6).numeral).toBe("vii°");
    expect(diatonicChord("C", "major", 4, { sevenths: true }).name).toBe("G7");
    expect(diatonicChord("A", "minor", 0).name).toBe("Am");
  });
  it("voice-leads smoothly", () => {
    const c = voiceLead([0, 4, 7], null);
    const f = voiceLead([5, 9, 0], c);
    const moved = f.reduce((s, n) => s + Math.min(...c.map((p) => Math.abs(p - n))), 0);
    expect(moved).toBeLessThanOrEqual(4);
  });
  it("names notes and bass", () => {
    expect(noteName(60)).toBe("C4");
    expect(bassNote(2)).toBeGreaterThanOrEqual(28);
    expect(bassNote(2) % 12).toBe(2);
  });
});
