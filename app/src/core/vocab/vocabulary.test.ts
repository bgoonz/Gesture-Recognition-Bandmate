import { describe, expect, it } from "vitest";
import { REST_ID, STOP_ID, stopSign } from "../signs/types";
import { addVocabulary, clearSigns, createLibrary, deleteVocabulary, findVocabulary, mainVocabulary, migrate, newVocabulary, parseSigns, renameVocabulary, setMain, setSigns, toFile } from "./vocabulary";

describe("vocabularies", () => {
  it("creates, renames, marks main, protects main from delete, clears", () => {
    let lib = createLibrary();
    expect(mainVocabulary(lib).name).toBe("Main");
    const r = addVocabulary(lib, "Main");
    lib = r.lib;
    expect(lib.vocabularies[1].name).toBe("Main 2");
    lib = renameVocabulary(lib, r.id, "Jazz set");
    lib = setMain(lib, r.id);
    expect(mainVocabulary(lib).name).toBe("Jazz set");
    expect(() => deleteVocabulary(lib, r.id)).toThrow();
    lib = deleteVocabulary(lib, lib.vocabularies[0].id);
    expect(lib.vocabularies.length).toBe(1);
    lib.vocabularies[0].signs.push({ id: "s", name: "s", intent: { type: "CHORD_OFF" }, variants: [{ id: "v", samples: [[1]] }] });
    lib = clearSigns(lib, r.id);
    expect(lib.vocabularies[0].signs.map((s) => s.id)).toEqual([REST_ID, STOP_ID]);
  });

  const sign = { id: "s", name: "s", intent: { type: "CHORD_OFF" as const }, variants: [{ id: "v", samples: [[1]] }] };

  it("deletes a non-main vocabulary and leaves the others alone", () => {
    const a = addVocabulary(createLibrary(), "Jazz");
    const b = addVocabulary(a.lib, "Rock");
    const lib = deleteVocabulary(b.lib, a.id);
    expect(lib.vocabularies.map((v) => v.name)).toEqual(["Main", "Rock"]);
    expect(lib.mainId).toBe(b.lib.mainId);
  });

  it("keeps the old name when renamed to blank, and ignores an unknown Main id", () => {
    const r = addVocabulary(createLibrary(), "Jazz");
    expect(findVocabulary(renameVocabulary(r.lib, r.id, "   "), r.id)?.name).toBe("Jazz");
    expect(setMain(r.lib, "nope").mainId).toBe(r.lib.mainId);
  });

  it("copies are independent, and clear all only touches the chosen vocabulary", () => {
    let lib = createLibrary();
    lib = setSigns(lib, lib.mainId, [sign]);
    const copy = addVocabulary(lib, "Copy", mainVocabulary(lib));
    expect(findVocabulary(copy.lib, copy.id)?.signs.map((s) => s.id)).toEqual([REST_ID, STOP_ID, "s"]);
    lib = clearSigns(copy.lib, copy.id);
    expect(findVocabulary(lib, copy.id)?.signs.map((s) => s.id)).toEqual([REST_ID, STOP_ID]);
    expect(mainVocabulary(lib).signs.map((s) => s.id)).toEqual([REST_ID, STOP_ID, "s"]);
  });

  it("migrates the earlier sign sets", () => {
    const signs = [{ id: "a", name: "A", intent: { type: "CHORD_OFF" }, variants: [{ id: "v", samples: [[1]] }] }];
    const lib = migrate({ signsets: { active: "x", sets: { main: { name: "Main", data: { version: 3, signs } }, x: { name: "Gig", data: { version: 3, signs: [] } } } } });
    expect(lib?.vocabularies.map((v) => v.name)).toEqual(["Main", "Gig"]);
    expect(mainVocabulary(lib!).signs.map((s) => s.id)).toEqual([REST_ID, STOP_ID, "a"]);
  });

  it("keeps names but asks to re-record very old files", () => {
    const r = parseSigns({ version: 1, signs: [{ id: "a", name: "A", intent: { type: "CHORD_OFF" } }] });
    expect(r.reRecord).toBe(true);
    expect(r.signs[1].variants[0].samples).toEqual([]);
  });
});

describe("built-in signs", () => {
  it("a library saved before the Stop sign existed gets it, second, with its fixed action", async () => {
    const { withBuiltIns } = await import("./vocabulary");
    const lib = withBuiltIns({ version: 1, mainId: "m", vocabularies: [{ id: "m", name: "Main", updatedAt: 0, signs: [{ id: "x", name: "X", intent: { type: "CHORD_OFF" }, variants: [] }, { id: REST_ID, name: "Just playing", intent: { type: "NONE" }, variants: [] }] }] });
    expect(lib.vocabularies[0].signs.map((s) => s.id)).toEqual([REST_ID, STOP_ID, "x"]);
    expect(lib.vocabularies[0].signs[1].intent).toEqual({ type: "PAUSE" });
  });
});

it("keeps modifiers through a file, on the Stop sign too", () => {
  const modifiers = [{ id: "m", change: { type: "INSTEAD" as const, intent: { type: "STOP_ALL" as const } }, takes: [], leaving: [], shared: false }];
  const v = newVocabulary("t", [{ ...stopSign(), modifiers }]);
  expect(parseSigns(JSON.parse(JSON.stringify(toFile(v)))).signs[1].modifiers).toEqual(modifiers);
});
