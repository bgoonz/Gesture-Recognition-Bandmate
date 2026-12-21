import { describe, expect, it } from "vitest";
import { REST_ID } from "../signs/types";
import { addVocabulary, clearSigns, createLibrary, deleteVocabulary, mainVocabulary, migrate, parseSigns, renameVocabulary, setMain } from "./vocabulary";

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
    expect(lib.vocabularies[0].signs.map((s) => s.id)).toEqual([REST_ID]);
  });

  it("migrates the earlier sign sets", () => {
    const signs = [{ id: "a", name: "A", intent: { type: "CHORD_OFF" }, variants: [{ id: "v", samples: [[1]] }] }];
    const lib = migrate({ signsets: { active: "x", sets: { main: { name: "Main", data: { version: 3, signs } }, x: { name: "Gig", data: { version: 3, signs: [] } } } } });
    expect(lib?.vocabularies.map((v) => v.name)).toEqual(["Main", "Gig"]);
    expect(mainVocabulary(lib!).signs.map((s) => s.id)).toEqual([REST_ID, "a"]);
  });

  it("keeps names but asks to re-record very old files", () => {
    const r = parseSigns({ version: 1, signs: [{ id: "a", name: "A", intent: { type: "CHORD_OFF" } }] });
    expect(r.reRecord).toBe(true);
    expect(r.signs[1].variants[0].samples).toEqual([]);
  });
});
