import { describe, expect, it } from "vitest";
import type { Settings } from "../settings";
import { fakeApp } from "./fakeApp";
import { run } from "./gate";
import type { Command, ControlContext, Source } from "./types";

const set = (control: string, value: unknown): Command => ({ do: "set", control, value });

function ask(commands: Command | Command[], { settings = {}, source = "voice", ...rest }: { settings?: Partial<Settings>; source?: Source } & Partial<Omit<ControlContext, "settings">> = {}) {
  const app = fakeApp(settings, rest);
  const before = app.settings;
  const done = run([commands].flat(), source, app);
  return { ...done, app, untouched: app.settings === before };
}

describe("a change says what it did, in the words on screen", () => {
  it.each<[Command, string]>([
    [set("tempo", 120), "Tempo 90 → 120"],
    [set("tempo", "120 bpm"), "Tempo 90 → 120"],
    [set("metronome", true), "Metronome on"],
    [set("metronome", "on"), "Metronome on"],
    [set("seventh_chords", "true"), "7th chords on"],
    [set("sign_sensitivity", "85%"), "Signs fire 100% → 85%"],
    [set("hold_ms", 300), "Hold before a sign counts 200 ms → 300 ms"],
    [set("motion_limit", 5), "Ignore hands moving faster than 3 palms/s → 5 palms/s"],
    [set("knob_sensitivity", "1.5"), "Knob sensitivity 1 → 1.5"],
    [set("height_knob", "space"), "Raising my hand controls Space"],
    [set("tilt_knob", "nothing"), "Tilting my hand controls nothing"],
    [set("chord_changes_land", "next bar"), "Changes land on the next bar"],
    [set("chord_signs_during_loop", "add"), "A chord sign during a loop joins the end of the loop"],
    [set("time_signature", "6/8"), "Time signature 6/8, from the next bar"],
    [set("key", "E minor"), "Key E minor"],
    [set("key", "G sharp"), "Key Ab major"],
    [set("key", "minor"), "Key D minor"],
    [{ do: "nudge", control: "key", by: -3 }, "Key B major"],
    [{ do: "nudge", control: "tempo", by: 6 }, "Tempo 90 → 96"],
    [{ do: "nudge", control: "tempo", times: 0.5 }, "Tempo 90 → 45"],
    [{ do: "nudge", control: "knob_sensitivity", by: 0.2 }, "Knob sensitivity 1 → 1.2"],
    [{ do: "toggle", control: "metronome" }, "Metronome on"],
    [set("instrument", "guitar"), "I play Guitar"],
    [set("instrument", "none"), "I play No instrument"],
    [set("sound_source", "logic"), "Sound comes from Logic"],
  ])("%j", (command, reply) => expect(ask(command)).toMatchObject({ ok: true, reply }));

  it("back to normal", () => {
    expect(ask({ do: "reset", control: "tempo" }, { settings: { bpm: 200 } }).reply).toBe("Tempo 200 → 90");
    expect(ask({ do: "reset", control: "tilt_knob" }, { settings: { tiltKnob: 3 } }).app.settings.tiltKnob).toBe(1);
  });

  it("a lower sensitivity on screen is a stricter recognizer", () => expect(ask(set("sign_sensitivity", 80)).app.settings.strict).toBe(1.25));

  it("reports the old and the new value", () => expect(ask(set("tempo", 120)).changes).toEqual([{ control: "tempo", old: 90, new: 120 }]));

  it("past the end: the nearest value, and it says so", () => {
    expect(ask(set("tempo", 400))).toMatchObject({ ok: true, reply: "Tempo 90 → 220, the highest" });
    expect(ask(set("sign_sensitivity", "lowest")).reply).toBe("Signs fire 100% → 50%, the lowest");
    expect(ask({ do: "nudge", control: "tempo", by: 6 }, { settings: { bpm: 220 } })).toMatchObject({ reply: "Tempo is already 220, the highest", changes: [] });
  });

  it("already so", () => {
    expect(ask(set("metronome", false)).reply).toBe("Metronome is already off");
    expect(ask(set("seventh_chords", false)).reply).toBe("7th chords are already off");
    expect(ask(set("time_signature", "4/4")).reply).toBe("Already so: Time signature 4/4");
  });

  it("asking for a fact changes nothing", () => {
    expect(ask({ do: "get", control: "metronome" })).toMatchObject({ reply: "Metronome is off", untouched: true });
    expect(ask({ do: "get", control: "midi_output" }, { mode: "play" }).ok).toBe(true);
  });
});

describe("refusals change nothing", () => {
  it.each<[string, Command, string]>([
    ["a setting that doesn't exist", set("strictness", 1), "I can't do that: there is no setting called strictness."],
    ["an unknown on/off word", set("metronome", "purple"), "I can't do that. Metronome: on or off."],
    ["no value", { do: "set", control: "metronome" }, "I can't do that. Metronome: on or off."],
    ["not a number", set("hold_ms", "long"), "I can't do that. Hold before a sign counts: 0 ms to 1500 ms."],
    ["an unknown choice", set("chord_changes_land", "next beat"), "I can't do that. Changes land: right away or on the next bar."],
    ["an unknown instrument", set("instrument", "tuba"), "I can't do that. I play: Drums, Guitar, Bass, Keys, Another instrument or No instrument."],
    ["an unknown key", set("key", "H"), "I can't do that. Key: any note from C to B, major or minor."],
    ["on, for a number", { do: "toggle", control: "tempo" }, "I can't do that. Tempo: 40 to 220."],
    ["up, for a choice", { do: "nudge", control: "time_signature", by: 1 }, "I can't do that. Time signature: 4/4, 3/4, 6/8, 5/8, 7/8, 5/4 or 12/8."],
  ])("%s", (_, command, reply) => expect(ask(command, { settings: { metro: true } })).toMatchObject({ ok: false, reply, changes: [], untouched: true }));

  it("all of the commands or none", () => {
    expect(ask([set("metronome", true), set("tempo", 100)])).toMatchObject({ ok: true, reply: "Metronome on; Tempo 90 → 100" });
    expect(ask([set("metronome", true), set("key", "purple")])).toMatchObject({ ok: false, untouched: true });
    expect(ask([set("tempo", 100), { do: "nudge", control: "tempo", by: 6 }]).app.settings.bpm).toBe(106);
  });

  it("not now: says why", () => {
    expect(ask(set("tempo", 100), { followingLogic: true }).reply).toBe("I can't do that: the tempo is following Logic.");
    expect(ask(set("sound_source", "logic"), { logic: "none" }).reply).toBe("I can't do that: no connection to Logic was found.");
    expect(ask(set("sound_source", "computer"), { logic: "none", settings: { midiOut: "x" } }).ok).toBe(true);
    expect(ask(set("hearing", "browser here"), { hearing: ["browser", "own"] }).ok).toBe(false);
  });

  it("what voice may touch: always, only in Train, or never", () => {
    for (const source of ["voice", "typed", "ai"] as const) {
      expect(ask(set("mute_browser_sound", true), { source }).reply).toBe("I can't do that: use “Sound comes from” in Settings.");
      expect(ask(set("sound_source", "logic"), { source, mode: "play" }).reply).toMatch(/^I can't do that while you play\. Go to Train first/);
      expect(ask(set("sound_source", "logic"), { source }).ok).toBe(true);
      expect(ask(set("metronome", true), { source, mode: "play" }).ok).toBe(true);
    }
    expect(ask(set("mute_browser_sound", true), { source: "screen", mode: "play" }).ok).toBe(true);
    expect(ask(set("midi_output", "Some port"), { source: "screen" }).app.settings.midiOut).toBe("Some port");
  });
});

it("chord signs take one path, also when they are set to what they already are", () => {
  expect(ask(set("chord_signs_during_loop", "add")).app.did).toEqual(["chord signs: add"]);
  expect(ask(set("chord_signs_during_loop", "add"), { settings: { chordSigns: "add" } })).toMatchObject({ changes: [], app: { did: ["chord signs: add"] } });
});
