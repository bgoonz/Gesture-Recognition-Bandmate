import { describe, expect, it } from "vitest";
import { newRun } from "../core/ai/assistant";
import type { Sign } from "../core/signs/types";
import { undoFor, type Snapshot } from "./undo";

const sign = { id: "s1", name: "One", aliases: [], intent: { type: "NONE" }, modifiers: [] } as unknown as Sign;
const before: Snapshot = {
  music: { macros: [64, 64], chord: null, progression: null, drone: false, rhythms: [], parts: [] },
  signs: [sign],
  view: { mode: "train", settingsOpen: false, showIntents: true },
  signSet: "main",
  kept: ["a"],
};
const after = (change: Partial<Snapshot>, ...did: string[]) => undoFor(before, { ...before, ...change }, { ...newRun("voice"), did });

describe("what undo puts back", () => {
  it("nothing for a command that changed nothing", () => expect(after({}, "status")).toBeNull());

  it("only the music when only that changed", () =>
    expect(after({ music: { ...before.music, drone: true } }, "drone")).toMatchObject({ music: before.music, signs: [], view: null, signSet: null, kept: [] }));

  it("only the screen", () => expect(after({ view: { ...before.view, mode: "play" } }, "set_mode")).toMatchObject({ music: null, view: before.view }));

  it("only the sign that changed", () => {
    const other = { ...sign, id: "s2" };
    const entry = undoFor({ ...before, signs: [sign, other] }, { ...before, signs: [{ ...sign, name: "Verse" }, other] }, newRun("voice"));
    expect(entry?.signs).toEqual([sign]);
  });

  it("the sign set, without touching the signs in either", () =>
    expect(after({ signSet: "jazz", signs: [] }, "use_vocabulary")).toMatchObject({ signSet: { old: "main", new: "jazz" }, signs: [] }));

  it("only the part that was kept now", () => expect(after({ kept: ["a", "b"] }, "keep_part")).toMatchObject({ kept: ["b"] }));

  it("a ramp or a drop out, although nothing has moved yet", () => {
    expect(after({}, "ramp_knob")).toMatchObject({ planned: "ramp", music: before.music });
    expect(after({}, "drop_out")).toMatchObject({ planned: "silence", music: null });
  });

  it("and says what can't be undone", () => {
    expect(after({}, "clear_log")?.final).toEqual(["a cleared log is gone"]);
    expect(after({}, "launch_scene")?.final).toEqual(["a scene that has started can't be taken back"]);
  });
});
