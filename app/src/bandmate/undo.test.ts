import { describe, expect, it } from "vitest";
import { newRun } from "../core/ai/assistant";
import type { Sign } from "../core/signs/types";
import type { Part } from "../core/rhythm/part";
import { asTheyWere, undoFor, type Snapshot } from "./undo";

const sign = { set: "main", id: "s1", name: "One", aliases: [], intent: { type: "NONE" }, modifiers: [] } as unknown as Sign & { set: string };
const part = { id: "a", name: "Funk bass" } as Part;
const before: Snapshot = {
  music: { macros: [64, 64], chord: null, progression: null, drone: false, rhythms: [], parts: [], levels: { drums: 100, percussion: 100, bass: 100, riff: 100 }, loop: [] },
  signs: [sign],
  view: { mode: "train", settingsOpen: false, showIntents: true },
  signSet: "main",
  kept: [part],
  sections: [],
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
    expect(entry?.signs).toEqual([{ old: sign, new: { ...sign, name: "Verse" } }]);
  });

  it("the sign set, without touching the signs in either", () =>
    expect(after({ signSet: "jazz", signs: [] }, "use_vocabulary")).toMatchObject({ signSet: { old: "main", new: "jazz" }, signs: [] }));

  it("only the part that was kept or renamed now", () => {
    const b = { id: "b", name: "Riff" } as Part;
    const now = [{ ...part, name: "Slap" }, b];
    const entry = after({ kept: now }, "keep_part")!;
    expect(entry).toMatchObject({ music: null, kept: [{ id: "a", was: part }, { id: "b", was: null }] });
    const later = { id: "c", name: "Kept by hand since" } as Part;
    expect(asTheyWere([...now, later], entry.kept)).toEqual([part, later]);
  });

  it("a ramp or a drop out, although nothing has moved yet", () => {
    expect(after({}, "ramp_knob")).toMatchObject({ planned: "ramp", music: before.music });
    expect(after({}, "drop_out")).toMatchObject({ planned: "silence", music: null });
  });

  it("and says what can't be undone", () => {
    expect(after({}, "clear_log")?.final).toEqual(["a cleared log is gone"]);
    expect(after({}, "launch_scene")?.final).toEqual(["a scene that has started can't be taken back"]);
  });
});
