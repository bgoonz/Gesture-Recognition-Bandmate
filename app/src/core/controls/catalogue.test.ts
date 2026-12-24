import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS, type Settings } from "../settings";
import { CONTROLS, NOT_CONTROLS } from "./catalogue";
import { fakeApp } from "./fakeApp";
import { run } from "./gate";
import { sanitizeSettings } from "./sanitize";
import { AI_SETTINGS, describeSettings, settingValues } from "./tools";

describe("the control list", () => {
  it("has every setting, or a reason why not", () => {
    const covered = new Set([...CONTROLS.flatMap((c) => c.keys), ...Object.keys(NOT_CONTROLS)]);
    expect([...covered].sort()).toEqual(Object.keys(DEFAULT_SETTINGS).sort());
  });

  it("is complete: unique ids, words to say, and a default that is a legal value", () => {
    expect(new Set(CONTROLS.map((c) => c.id)).size).toBe(CONTROLS.length);
    for (const c of CONTROLS) {
      expect(c.says.length, c.id).toBeGreaterThan(0);
      expect(c.says.every((w) => w === w.toLowerCase()), c.id).toBe(true);
      const value = c.get({ settings: DEFAULT_SETTINGS });
      if (c.kind === "number") {
        expect(value, c.id).toBe(c.default);
        expect(c.default >= c.min && c.default <= c.max, c.id).toBe(true);
      }
      if (c.kind === "choice" && !c.open) expect(c.options.map((o) => o.value), c.id).toContain(value);
    }
  });

  it("reads back every value it is given", () => {
    for (const c of CONTROLS) {
      const values = c.kind === "on/off" ? [true, false] : c.kind === "number" ? [c.min, c.max, c.min + c.step] : c.options.map((o) => o.value);
      for (const value of values) {
        const app = fakeApp();
        run([{ do: "set", control: c.id, value }], "screen", app);
        expect(c.get(app), `${c.id} = ${value}`).toBe(value);
      }
    }
  });

  it("no two options of a choice are said the same way", () => {
    for (const c of CONTROLS) {
      if (c.kind !== "choice") continue;
      const words = c.options.flatMap((o) => o.says);
      expect(new Set(words).size, c.id).toBe(words.length);
    }
  });
});

describe("saved settings", () => {
  const saved = (x: object) => sanitizeSettings(x as Partial<Settings>);

  it("the defaults are left alone", () => expect(saved({})).toEqual(DEFAULT_SETTINGS));

  it("numbers are pulled into range, and nonsense becomes the default", () => {
    expect(saved({ bpm: 999, dwell: -5, motion: 0, knobGain: "1.5" })).toMatchObject({ bpm: 220, dwell: 0, motion: 0.5, knobGain: 1.5 });
    expect(saved({ bpm: "fast", metro: "yes", meter: "9/9", chordSigns: "explode", heightKnob: 12, tonic: "H", mode: "blue" })).toMatchObject({
      bpm: 90, metro: false, meter: "4/4", chordSigns: "take over", heightKnob: 0, tonic: "D", mode: "major",
    });
  });

  it("the sign sensitivity keeps its exact saved value", () => {
    expect(saved({ strict: 1.3 }).strict).toBe(1.3);
    expect(saved({ strict: 9 }).strict).toBe(2);
  });

  it("an AI model that isn't in the list becomes the default", () => expect(saved({ aiModel: "some/model" }).aiModel).toBe(DEFAULT_SETTINGS.aiModel));
});

describe("what the AI is told", () => {
  it("the names, ranges and choices on screen, and never the inverted sensitivity", () => {
    const text = describeSettings();
    for (const c of CONTROLS.filter((x) => AI_SETTINGS.includes(x.id))) expect(text).toContain(`${c.id}: "${c.label}"`);
    expect(text).toContain("from 50 to 160 (%), default 100");
    expect(text).not.toMatch(/strictness/i);
    expect(Object.keys(settingValues(DEFAULT_SETTINGS))).toEqual(AI_SETTINGS);
  });

  it("nothing it may not change", () => {
    for (const id of ["midi_output", "clock_input", "mute_browser_sound"]) expect(AI_SETTINGS).not.toContain(id);
  });
});
