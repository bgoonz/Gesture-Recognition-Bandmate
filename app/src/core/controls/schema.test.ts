import { describe, expect, it } from "vitest";
import { ACTIONS, findAction, type Given } from "./actions";
import { checkCalls } from "./calls";
import { fakeApp } from "./fakeApp";
import { missing, wrongArgs } from "./schema";

const ai = (name: string, args: Given) => checkCalls([{ name, args }], "ai", fakeApp());

describe("the AI's arguments", () => {
  it.each<[string, Given, RegExp]>([
    ["set_chord", {}, /doesn't say degree/],
    ["set_chord", { degree: 8 }, /1 to 7/],
    ["set_chord", { degree: "4" }, /1 to 7/],
    ["set_chord", { degree: 1.5 }, /1 to 7/],
    ["launch_scene", { scene: 0 }, /1 to 8/],
    ["launch_scene", { scene: 9 }, /1 to 8/],
    ["stop_part", {}, /doesn't say kind/],
    ["stop_part", { kind: "trumpet" }, /kind is drums/],
    ["change_drums", {}, /add or remove/],
    ["change_drums", { add: ["gong"] }, /add is/],
    ["set_knob", { knob: "Space" }, /doesn't say/],
    ["drop_out", {}, /doesn't say bars/],
    ["drop_out", { bars: 99 }, /0 to 32/],
    ["drone", { on: "yes" }, /on or off/],
    ["play_part", { kind: "bass", name: "bass", code: " " }, /code is missing/],
    ["play_progression", { chords: [] }, /chords/],
    ["play_progression", { chords: [{ bars: 1 }] }, /doesn't say degree/],
    ["play_progression", { chords: [{ degree: 9 }] }, /1 to 7/],
    ["set_key", { tonic: "C", mode: "dorian" }, /major/i],
    ["chord_signs", { do: "explode" }, /./],
    ["change_setting", { setting: "metronome" }, /doesn't say value/],
    ["pause", { on: true, bars: 2 }, /no “bars”/],
    ["make_coffee", {}, /no action called make_coffee/],
  ])("%s %j is refused", (name, args, why) => {
    const { ok, reply } = ai(name, args);
    expect(ok).toBe(false);
    expect(reply).toMatch(/^I can't do that/);
    expect(reply).toMatch(why);
  });

  it.each<[string, Given]>([
    ["set_chord", { degree: 4 }],
    ["play_progression", {}],
    ["play_progression", { chords: [{ degree: 1 }, { degree: 5, bars: 2 }] }],
    ["set_key", { tonic: "E", mode: "minor" }],
    ["change_drums", { add: ["cowbell"] }],
    ["set_knob", { knob: "Space", change: 25 }],
    ["come_back", {}],
    ["change_setting", { setting: "metronome", value: true }],
  ])("%s %j is fine", (name, args) => expect(ai(name, args)).toMatchObject({ ok: true }));

  it("one bad call stops the good ones too", () => {
    const calls = [{ name: "drone", args: { on: true } }, { name: "launch_scene", args: { scene: 12 } }];
    expect(checkCalls(calls, "ai", fakeApp()).ok).toBe(false);
  });
});

describe("every action", () => {
  it.each(ACTIONS.map((a) => [a.id, a] as const))("%s describes itself consistently", (id, a) => {
    expect(findAction(id)).toBe(a); // no second one with this name
    expect(a.examples.length).toBeGreaterThan(0);
    expect(a.args.required.filter((r) => !(r in a.args.properties))).toEqual([]);
    const needed = a.args.required.length || a.args.minProperties;
    expect(missing(a.args, {}) !== null).toBe(!!needed);
    expect(wrongArgs(a.args, { nonsense: 1 })).toMatch(/nonsense/);
  });
});
