// Vocabularies: named, reusable hand-sign languages. One is marked Main and is what the app
// opens with; others can be made and switched to in Settings. Pure functions over plain data.
import type { Intent } from "../intents/intents";
import { newId, REST_ID, restSign, STOP_ID, stopSign, type Sign } from "../signs/types";

export interface Vocabulary {
  id: string;
  name: string;
  signs: Sign[];
  updatedAt: number;
}

export interface Library {
  version: 1;
  mainId: string;
  vocabularies: Vocabulary[];
}

/** File format of signs (shared with the earlier test page's "Save to file"). */
export interface SignsFile {
  version: number;
  signs: { id: string; name: string; aliases?: string[]; intent: Intent; variants?: Sign["variants"]; modifiers?: Sign["modifiers"] }[];
  kind?: "bandmate-vocabulary";
  name?: string;
}

/** Make sure the built-in signs exist, first in the list: "just playing", then "Stop". */
export function withRest(signs: Sign[]): Sign[] {
  const rest = signs.find((s) => s.id === REST_ID) ?? restSign();
  const stop = signs.find((s) => s.id === STOP_ID) ?? stopSign();
  return [rest, { ...stop, intent: { type: "PAUSE" } }, ...signs.filter((s) => s.id !== REST_ID && s.id !== STOP_ID)];
}

/** A library saved before a built-in sign existed gets it. */
export const withBuiltIns = (lib: Library): Library => ({ ...lib, vocabularies: lib.vocabularies.map((v) => ({ ...v, signs: withRest(v.signs) })) });

export function newVocabulary(name: string, signs: Sign[] = []): Vocabulary {
  return { id: newId("voc"), name, signs: withRest(signs), updatedAt: Date.now() };
}

export function createLibrary(): Library {
  const main = newVocabulary("Main");
  return { version: 1, mainId: main.id, vocabularies: [main] };
}

/**
 * Read a signs file. Files before version 3 used a different hand normalization, so their
 * samples can't be reused: names and actions are kept and the signs need recording again.
 */
export function parseSigns(json: unknown): { signs: Sign[]; reRecord: boolean } {
  const f = json as SignsFile;
  if (!f || !Array.isArray(f.signs)) throw new Error("not a Bandmate signs file");
  const old = (f.version ?? 1) < 3;
  const signs = f.signs.map((s) => ({
    id: s.id,
    name: s.name,
    ...(s.aliases?.length ? { aliases: s.aliases } : {}),
    intent: s.intent,
    ...(!old && s.modifiers?.length ? { modifiers: s.modifiers } : {}),
    variants: !old && s.variants?.length ? s.variants : [{ id: "v1", samples: [] }],
  }));
  return { signs: withRest(signs), reRecord: old && signs.some((s) => s.id !== REST_ID && s.id !== STOP_ID) };
}

export function toFile(v: Vocabulary): SignsFile {
  return { kind: "bandmate-vocabulary", version: 3, name: v.name, signs: v.signs };
}

/** Bring over what earlier versions saved: sign sets (IndexedDB) or a single signs list (localStorage). */
export function migrate(legacy: { signsets?: unknown; signsJson?: string | null }): Library | null {
  const sets = legacy.signsets as { sets?: Record<string, { name: string; data: unknown }> } | undefined;
  if (sets?.sets && Object.keys(sets.sets).length) {
    const vocabularies: Vocabulary[] = [];
    let mainId = "";
    for (const [id, st] of Object.entries(sets.sets)) {
      let signs: Sign[] = withRest([]);
      try {
        signs = parseSigns(st.data).signs;
      } catch {
        /* keep an empty vocabulary */
      }
      const v = { ...newVocabulary(st.name || "Untitled", signs) };
      if (id === "main") mainId = v.id;
      vocabularies.push(v);
    }
    return { version: 1, mainId: mainId || vocabularies[0].id, vocabularies };
  }
  if (legacy.signsJson) {
    try {
      const lib = createLibrary();
      lib.vocabularies[0].signs = parseSigns(JSON.parse(legacy.signsJson)).signs;
      return lib;
    } catch {
      return null;
    }
  }
  return null;
}

// ---- operations: each returns a new Library, so the UI sees the change ----

const replace = (lib: Library, id: string, fn: (v: Vocabulary) => Vocabulary): Library => ({
  ...lib,
  vocabularies: lib.vocabularies.map((v) => (v.id === id ? { ...fn(v), updatedAt: Date.now() } : v)),
});

export const findVocabulary = (lib: Library, id: string) => lib.vocabularies.find((v) => v.id === id);
export const mainVocabulary = (lib: Library) => findVocabulary(lib, lib.mainId) ?? lib.vocabularies[0];

export function uniqueName(lib: Library, name: string): string {
  const names = new Set(lib.vocabularies.map((v) => v.name.toLowerCase()));
  if (!names.has(name.toLowerCase())) return name;
  for (let i = 2; ; i++) if (!names.has(`${name} ${i}`.toLowerCase())) return `${name} ${i}`;
}

export function addVocabulary(lib: Library, name: string, copyOf?: Vocabulary): { lib: Library; id: string } {
  const signs = copyOf ? (JSON.parse(JSON.stringify(copyOf.signs)) as Sign[]) : [];
  const v = newVocabulary(uniqueName(lib, name.trim() || "Untitled"), signs);
  return { lib: { ...lib, vocabularies: [...lib.vocabularies, v] }, id: v.id };
}

export const renameVocabulary = (lib: Library, id: string, name: string) => replace(lib, id, (v) => ({ ...v, name: name.trim() || v.name }));

export const setMain = (lib: Library, id: string): Library => (findVocabulary(lib, id) ? { ...lib, mainId: id } : lib);

/** The Main vocabulary can't be deleted (mark another one Main first). */
export function deleteVocabulary(lib: Library, id: string): Library {
  if (id === lib.mainId) throw new Error("The default sign set can't be deleted. Make another one the default first.");
  return { ...lib, vocabularies: lib.vocabularies.filter((v) => v.id !== id) };
}

export const setSigns = (lib: Library, id: string, signs: Sign[]) => replace(lib, id, (v) => ({ ...v, signs: withRest(signs) }));

/** Remove every sign, and the "just playing" and "Stop" samples. */
export const clearSigns = (lib: Library, id: string) => replace(lib, id, (v) => ({ ...v, signs: withRest([]) }));
