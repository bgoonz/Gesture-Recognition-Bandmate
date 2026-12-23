import { describe, expect, it } from "vitest";
import { bassNote, changeChord, chordScale, diatonicChord, fitScale, namedChord, namedSeventh, noteName, voiceLead, type ChordChange } from "./theory";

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

describe("chords changed by a modifier", () => {
  const inD = (degree: number, change: ChordChange, sevenths = false) =>
    changeChord(diatonicChord("D", "major", degree, { sevenths }), change, diatonicChord("D", "major", degree, { sevenths: true }));

  it.each([
    [0, "swap", "Dm", "i"], [1, "swap", "E", "II"], [6, "swap", "C#", "VII"],
    [0, "augmented", "Daug", "I+"], [1, "diminished", "Edim", "ii°"], [4, "seventh", "A7", "V"], [0, "seventh", "Dmaj7", "I"], [6, "minor", "C#m", "vii"],
  ] as const)("degree %i, %s: %s", (degree, change, name, numeral) => {
    expect(inD(degree, change)).toMatchObject({ name, numeral });
  });
  it("plays the right notes", () => {
    expect(inD(0, "minor").pitchClasses).toEqual([2, 5, 9]);
    expect(inD(0, "augmented").pitchClasses).toEqual([2, 6, 10]);
    expect(inD(0, "diminished").pitchClasses).toEqual([2, 5, 8]);
  });
  it("keeps a seventh that was there, except augmented", () => {
    expect(inD(0, "minor", true).name).toBe("Dm7");
    expect(inD(0, "diminished", true).name).toBe("Dm7b5");
    expect(inD(0, "augmented", true).pitchClasses).toHaveLength(3);
  });
  it("works on chords by name", () => {
    const a = namedChord(9, "major");
    expect(changeChord(a, "swap", namedSeventh(9, "major"))).toMatchObject({ name: "Am", numeral: "Am" });
    expect(changeChord(a, "seventh", namedSeventh(9, "major"))).toMatchObject({ name: "A7", pitchClasses: [9, 1, 4, 7] });
    expect(namedSeventh(9, "minor").name).toBe("Am7");
  });
  it("moves the scale onto the changed chord", () => {
    const dm = inD(0, "minor");
    const scale = [0, 1, 2, 3, 4, 7, 9].map((n) => fitScale(dm, n, chordScale("major", 0, n)));
    expect(scale).toEqual([0, 2, 3, 5, 7, 12, 15]);
  });
});
