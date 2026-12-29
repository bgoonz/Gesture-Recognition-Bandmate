// Earlier versions of the signs, kept without being asked. Pure: the storing is in bandmate/signBackups.ts.
import { isBuiltIn, sampleCount, type Sign } from "../signs/types";
import type { Library } from "./vocabulary";

export interface Backup {
  id: string;
  /** When it was kept. */
  at: number;
  library: Library;
}

/** How many earlier versions are kept. */
export const KEEP = 10;

/** Everything in the library that someone would miss, as short marks that are quick to compare. */
function marks(lib: Library): string[] {
  const recording = (list: readonly unknown[] | undefined) => `${list?.length ?? 0}${list?.length ? JSON.stringify(list[list.length - 1]) : ""}`;
  const ofSign = (s: Sign) => [
    ...(isBuiltIn(s.id) ? [] : [JSON.stringify([s.name, s.intent])]),
    ...s.variants.map((v) => `${v.id} ${recording(v.samples)} ${recording(v.takes)}`).filter((m) => !m.endsWith(" 0 0")),
    ...(s.modifiers ?? []).map((m) => `${m.id} ${JSON.stringify(m.change)} ${recording(m.takes)}`),
  ];
  return lib.vocabularies.flatMap((v) => v.signs.flatMap((s) => ofSign(s).map((m) => `${v.id} ${s.id} ${m}`)));
}

/** The library holds something that this backup doesn't. Deleting several signs in a row therefore needs only one backup. */
export function hasNew(lib: Library, backup: Backup | undefined): boolean {
  const kept = new Set(backup ? marks(backup.library) : []);
  return marks(lib).some((m) => !kept.has(m));
}

/** The backups, newest first, with this version added when it holds something new. */
export const withBackup = (backups: readonly Backup[], library: Library, at: number): readonly Backup[] =>
  hasNew(library, backups[0]) ? [{ id: `backup${at}`, at, library }, ...backups].slice(0, KEEP) : backups;

/** "6 signs, 5 recorded: One, Two, Fist…" */
export function describeLibrary(lib: Library): string {
  const signs = lib.vocabularies.flatMap((v) => v.signs.filter((s) => !isBuiltIn(s.id)));
  const recorded = signs.filter((s) => sampleCount(s) > 0).length;
  const names = signs.slice(0, 5).map((s) => s.name).join(", ");
  const sets = lib.vocabularies.length > 1 ? ` in ${lib.vocabularies.length} sets` : "";
  return `${signs.length} sign${signs.length === 1 ? "" : "s"}${sets}, ${recorded} recorded${names ? `: ${names}${signs.length > 5 ? "…" : ""}` : ""}`;
}
