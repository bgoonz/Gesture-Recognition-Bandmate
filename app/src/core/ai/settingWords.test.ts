import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS, sanitizeSettings, type Settings } from "../settings";
import { describeChange, SETTING_NAMES, settingPatch, settingValues, type SettingName } from "./settingWords";
import { TOOLS } from "./tools";

/** What Kazoo answers to a change, and the settings after it. */
function change(name: SettingName, value: unknown, before: Settings = DEFAULT_SETTINGS) {
  const patch = settingPatch(name, value);
  if (typeof patch === "string") return { said: patch, after: before };
  const after = sanitizeSettings({ ...before, ...patch });
  return { said: describeChange(name, before, after), after };
}

describe("settings in Kazoo's words", () => {
  it.each([
    ["metronome", "true", "Metronome on"],
    ["metronome", "false", "Metronome off"],
    ["seventh_chords", "true", "7th chords on"],
    ["mute_browser_sound", true, "Mute browser sound on"],
    ["chord_changes_land", "next bar", "Changes land on the next bar"],
    ["chord_changes_land", "right away", "Changes land right away"],
    ["height_knob", "space", "Raising my hand controls Space"],
    ["tilt_knob", "nothing", "Tilting my hand controls nothing"],
    ["chord_signs_during_loop", "add", "A chord sign during a loop joins the end of the loop"],
    ["instrument", "Guitar", "I play: Guitar"],
    ["instrument", "none", "I play: No instrument"],
    ["instrument", "tuba", "I know drums, guitar, bass, keys, other, none. Which one?"],
    ["both_hands", "true", "Signs can use both hands"],
    ["both_hands", "false", "Signs use one hand, the closest to the camera"],
    ["hold_ms", "300", "Hold before a sign counts: 200 ms → 300 ms"],
    ["motion_limit", 5, "Ignore hands moving faster than: 3 palms/s → 5 palms/s"],
    ["knob_sensitivity", "1.5", "Knob sensitivity: 1 → 1.5"],
    ["sign_sensitivity", "85%", "Signs fire: 100% → 85%"],
    ["sign_sensitivity", "400", "Signs fire: 100% → 160%"],
    ["sign_sensitivity", 100, "Signs fire: still 100%"],
  ] as const)("%s %s", (name, value, said) => expect(change(name, value).said).toBe(said));

  it("a lower sensitivity on screen is a stricter recognizer", () => {
    const { after } = change("sign_sensitivity", 80);
    expect(after.strict).toBe(1.25);
    expect(settingValues(after).sign_sensitivity).toBe(80);
  });

  it("says what is possible instead of guessing", () => {
    for (const x of ["next beat", "purple"]) {
      const r = change("chord_changes_land", x, { ...DEFAULT_SETTINGS, quant: "bar" });
      expect(r.said).toBe("Changes can land right away or on the next bar. Which one?");
      expect(r.after.quant).toBe("bar");
    }
    expect(change("chord_signs_during_loop", "explode").said).toMatch(/take over, add or swap/);
    expect(() => settingPatch("hold_ms", "long")).toThrow("not a number");
    expect(() => settingPatch("strictness", 1)).toThrow("no setting");
  });

  it("the AI sees the names and numbers on screen, and never the inverted one", () => {
    const tool = TOOLS.find((t) => t.function.name === "change_setting")!;
    expect(JSON.stringify(tool)).not.toMatch(/strictness/i);
    for (const label of ["Signs fire", "7th chords", "Metronome", "Raising my hand controls", "Tilting my hand controls", "Use both hands for signs", "Hold before a sign counts", "Ignore hands moving faster than", "Knob sensitivity", "A chord sign during a loop", "Mute browser sound"]) {
      expect(tool.function.description).toContain(`"${label}"`);
    }
    expect(Object.keys(settingValues(DEFAULT_SETTINGS)).sort()).toEqual(Object.keys(SETTING_NAMES).sort());
  });
});
