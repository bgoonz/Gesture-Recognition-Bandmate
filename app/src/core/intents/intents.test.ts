import { describe, expect, it } from "vitest";
import { namedChord } from "../music/theory";
import { CHOICE_MENUS, describeIntent, INTENT_CHOICES, menuOf } from "./intents";

describe("sign action menus", () => {
  it("chords come in Major and Minor sections, by name", () => {
    const [major, minor] = CHOICE_MENUS.chord;
    expect(major.label).toBe("Major");
    expect(minor.label).toBe("Minor");
    expect(major.choices.map((c) => c.label).slice(0, 3)).toEqual(["C", "C#", "D"]);
    expect(minor.choices[9].label).toBe("Am");
    expect(describeIntent(minor.choices[11].intent)).toBe("chord Bm");
  });

  it("each action is in exactly one menu, and every choice is in the full list", () => {
    expect(menuOf({ type: "DRONE_NOTE", note: 2 })).toBe("tone");
    expect(menuOf({ type: "SET_CHORD", degree: 3 })).toBe("chord");
    expect(menuOf({ type: "RHYTHM_TOGGLE", pattern: "congas" })).toBe("rhythm");
    expect(menuOf({ type: "RHYTHM_STOP" })).toBe("stop");
    expect(menuOf({ type: "DRONE_TOGGLE" })).toBe("tone");
    expect(menuOf({ type: "PAUSE" })).toBeNull(); // the Stop sign's own action
    const labels = INTENT_CHOICES.map((c) => JSON.stringify(c.intent));
    expect(new Set(labels).size).toBe(labels.length);
  });

  it("named chords are the same whatever the key", () => {
    expect(namedChord(11, "minor")).toMatchObject({ name: "Bm", pitchClasses: [11, 2, 6] });
    expect(namedChord(7, "major", { sevenths: true })).toMatchObject({ name: "Gmaj7", pitchClasses: [7, 11, 2, 6] });
  });

  it("writes out a loop that mixes the key's chords and chords by name", () => {
    expect(describeIntent({ type: "PROGRESSION_TOGGLE", progression: [{ degree: 0, bars: 2 }, { root: 7, quality: "major", bars: 1 }, { root: 11, quality: "minor", bars: 1 }] })).toBe("chord loop on/off: I×2 G Bm");
  });
});
