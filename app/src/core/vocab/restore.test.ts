import { describe, expect, it } from "vitest";
import { newId, REST_ID, STOP_ID, type Modifier, type Sign, type Variant } from "../signs/types";
import { describeLibrary, hasNew, KEEP, withBackup, type Backup } from "./backups";
import { putBack } from "./restore";
import { addVocabulary, clearSigns, createLibrary, deleteVocabulary, mainVocabulary, setSigns, type Library } from "./vocabulary";

const way = (id: string, value?: number): Variant => ({ id, samples: value === undefined ? [] : [[value]] });
const take = { hand: "Right", frames: [] } as unknown as Modifier["takes"][number];
const modifier: Modifier = { id: "m", change: { type: "CHORD", to: "minor" }, takes: [take], leaving: [], shared: true };
const sign = (id: string, variants = [way(`${id}v`, 1)], extra: Partial<Sign> = {}): Sign => ({ id, name: id, intent: { type: "SET_CHORD", degree: 0 }, variants, ...extra });
const main = (lib: Library) => mainVocabulary(lib).signs;
const change = (lib: Library, fn: (signs: Sign[]) => Sign[]) => setSigns(lib, lib.mainId, fn(main(lib)));
const edit = (lib: Library, id: string, patch: Partial<Sign>) => change(lib, (all) => all.map((s) => (s.id === id ? { ...s, ...patch } : s)));
const full = () => change(createLibrary(), (all) => [...all, sign("a"), sign("b", [way("b1", 1), way("b2", 2)], { modifiers: [modifier] }), sign("c")]);
const find = (lib: Library, id: string) => main(lib).find((s) => s.id === id)!;

describe("taking back a deletion", () => {
  it("puts a sign back in its place, and keeps what was done since", () => {
    const before = full();
    const after = change(before, (all) => all.filter((s) => s.id !== "b"));
    const now = edit(change(after, (all) => [...all, sign("d")]), "a", { name: "renamed" });
    const back = putBack(now, before, after);
    expect(main(back).map((s) => s.name)).toEqual(["Just playing", "Stop", "renamed", "b", "c", "d"]);
    expect(find(back, "b")).toEqual(find(before, "b"));
  });

  it("changes nothing when it is already back", () => {
    const before = full();
    const after = change(before, (all) => all.filter((s) => s.id !== "b"));
    expect(main(putBack(before, before, after))).toEqual(main(before));
  });

  it("two deletions can be taken back in either order", () => {
    const lib = full();
    const one = change(lib, (all) => all.filter((s) => s.id !== "a"));
    const two = change(one, (all) => all.filter((s) => s.id !== "c"));
    for (const steps of [[[one, two], [lib, one]], [[lib, one], [one, two]]]) {
      const back = steps.reduce((now, [b, a]) => putBack(now, b, a), two);
      expect(main(back).map((s) => s.id).sort()).toEqual(main(lib).map((s) => s.id).sort());
    }
  });

  it("a cleared recording comes back; one made since is kept beside it", () => {
    const before = full();
    const after = edit(before, "a", { variants: [way("av")] });
    expect(find(putBack(after, before, after), "a").variants).toEqual([way("av", 1)]);
    const again = edit(after, "a", { variants: [way("av", 9)] });
    expect(find(putBack(again, before, after), "a").variants.map((v) => v.samples)).toEqual([[[9]], [[1]]]);
  });

  it("another way, and a modifier or its recording", () => {
    const before = full();
    const less = edit(before, "b", { variants: [way("b1", 1)], modifiers: [] });
    expect(find(putBack(less, before, less), "b")).toEqual(find(before, "b"));
    const cleared = edit(before, "b", { modifiers: [{ ...modifier, takes: [] }] });
    expect(find(putBack(cleared, before, cleared), "b").modifiers).toEqual([modifier]);
    const again = edit(cleared, "b", { modifiers: [{ ...modifier, change: { type: "CHORD", to: "major" } }] });
    expect(find(putBack(again, before, cleared), "b").modifiers).toEqual([{ ...modifier, change: { type: "CHORD", to: "major" }, takes: [take, take] }]);
  });

  it("every sign at once, the built-in ones with their names and recordings", () => {
    const before = edit(edit(full(), STOP_ID, { name: "Freeze", variants: [way("x", 5), way("y", 6)] }), REST_ID, { variants: [way("v1", 7)] });
    const after = clearSigns(before, before.mainId);
    expect(main(putBack(after, before, after))).toEqual(main(before));
  });

  it("a whole set, and a name that was taken meanwhile gets a number", () => {
    const { lib: before, id } = addVocabulary(full(), "Jazz");
    const after = deleteVocabulary(before, id);
    expect(putBack(after, before, after).vocabularies).toEqual(before.vocabularies);
    const now = addVocabulary(after, "Jazz").lib;
    expect(putBack(now, before, after).vocabularies.map((v) => v.name)).toEqual(["Main", "Jazz 2", "Jazz"]);
  });
});

describe("earlier versions", () => {
  const start = (lib: Library): readonly Backup[] => withBackup([], lib, 1);

  it("nothing is kept of an app without signs", () => expect(start(createLibrary())).toEqual([]));

  it("deleting several signs in a row needs one version", () => {
    let lib = full();
    let kept = start(lib);
    for (const id of ["a", "b", "c"]) {
      lib = change(lib, (all) => all.filter((s) => s.id !== id));
      kept = withBackup(kept, lib, 2);
    }
    expect(kept).toHaveLength(1);
  });

  it("a new recording, name, action or modifier is something new", () => {
    const [kept] = start(full());
    const patches: Partial<Sign>[] = [{ name: "z" }, { intent: { type: "CHORD_OFF" } }, { variants: [way("av", 2)] }, { variants: [way("av", 1), way("n", 1)] }, { modifiers: [{ ...modifier, id: "n" }] }];
    for (const patch of patches) expect(hasNew(edit(full(), "a", patch), { ...kept, library: { ...kept.library } }), JSON.stringify(patch)).toBe(true);
  });

  it("keeps the last few, newest first", () => {
    let kept: readonly Backup[] = [];
    let lib = full();
    for (let i = 1; i <= KEEP + 3; i++) {
      lib = change(lib, (all) => [...all, sign(newId("s"))]);
      kept = withBackup(kept, lib, i);
    }
    expect(kept.map((b) => b.at)).toEqual(Array.from({ length: KEEP }, (_, i) => KEEP + 3 - i));
  });

  it("says what is in one", () => expect(describeLibrary(edit(full(), "a", { variants: [way("av")] }))).toBe("3 signs, 2 recorded: a, b, c"));
});
