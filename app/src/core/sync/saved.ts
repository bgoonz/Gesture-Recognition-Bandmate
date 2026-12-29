// What an account keeps, cut into items: each sign set, section and kept part, and one for the settings.
// Items are saved one by one, so a change on one computer only meets a change to the same thing on another.
import { sanitizeSettings } from "../controls/sanitize";
import { upgradeSection, type Section } from "../music/playing";
import { upgradePart, type Part } from "../rhythm/part";
import type { Settings } from "../settings";
import { isBuiltIn, newId, sampleCount } from "../signs/types";
import * as V from "../vocab/vocabulary";

/** Everything the player made, as the app holds it. Never changed in place. */
export interface Saved {
  library: V.Library;
  sections: readonly Section[];
  parts: readonly Part[];
  settings: Settings;
}

/** The item with the settings. */
export const SETUP = "setup";
export interface Setup {
  mainId: string;
  settings: Partial<Settings>;
}

/** About this computer, what is plugged into it, and where its camera and microphone stand, so they stay here. */
const STAYS_HERE = ["midiOut", "clockIn", "nudge", "switches", "mute", "micAsked", "hearing", "mic", "hitTriggers", "followTempo", "hitSensitivity", "signZone", "zoneLine"] as const satisfies (keyof Settings)[];
const travels = (settings: Partial<Settings>) => Object.fromEntries(Object.entries(settings).filter(([k]) => !(STAYS_HERE as readonly string[]).includes(k))) as Partial<Settings>;

type Kind = "set" | "section" | "part";
interface Thing {
  id: string;
  name: string;
}
const keyOf = (kind: Kind, { id }: Thing) => `${kind}:${id}`;
const keysOf = (kind: Kind, things: readonly Thing[]) => things.map((t) => keyOf(kind, t));
export const isSetKey = (key: string) => key.startsWith("set:");

export const itemKeys = (s: Pick<Saved, "library" | "sections" | "parts">) => [...keysOf("set", s.library.vocabularies), ...keysOf("section", s.sections), ...keysOf("part", s.parts)];

export function toItems({ library, sections, parts, settings }: Saved): Map<string, object> {
  const setup: Setup = { mainId: library.mainId, settings: travels(settings) };
  const things = [...library.vocabularies, ...sections, ...parts];
  const keys = itemKeys({ library, sections, parts });
  return new Map<string, object>([...things.map((t, i): [string, object] => [keys[i], t]), [SETUP, setup]]);
}

/** The settings from the account, with what was changed here since `before`, when both last agreed. */
export function mergeSetup(before: Setup | undefined, here: Setup, theirs: Setup): Setup {
  if (!before) return theirs;
  const changed = Object.entries(here.settings).filter(([k, v]) => v !== before.settings[k as keyof Settings]);
  return { mainId: here.mainId !== before.mainId ? here.mainId : theirs.mainId, settings: { ...theirs.settings, ...Object.fromEntries(changed) } };
}

export interface Changes {
  /** Items as they are in the account. */
  put: ReadonlyMap<string, unknown>;
  remove: ReadonlySet<string>;
  /** Items that were changed here too: this computer's becomes a second one, under another name. */
  keepBoth: ReadonlySet<string>;
}

/** The name, with a number when something already has it. */
function freeName(things: readonly Thing[], name: string): string {
  const taken = new Set(things.map((t) => t.name.toLowerCase()));
  if (!taken.has(name.toLowerCase())) return name;
  for (let n = 2; ; n++) if (!taken.has(`${name} ${n}`.toLowerCase())) return `${name} ${n}`;
}

function changeList<T extends Thing>(kind: Kind, now: readonly T[], { put, remove, keepBoth }: Changes, read: (raw: T) => T): readonly T[] {
  const mine = (key: string) => key.startsWith(`${kind}:`);
  if (![...put.keys(), ...remove].some(mine)) return now;
  let list = now.filter((t) => !remove.has(keyOf(kind, t)));
  for (const [key, raw] of put) {
    if (!mine(key)) continue;
    const theirs = read(raw as T);
    if (keyOf(kind, theirs) !== key) throw new Error("a saved item is damaged");
    const at = list.findIndex((t) => t.id === theirs.id);
    const own = list[at];
    // Two things can't share a name: it is how they are asked for out loud.
    list = list.map((t) => (t !== own && t.name.toLowerCase() === theirs.name.toLowerCase() ? { ...t, name: freeName([...list, theirs], t.name) } : t));
    list = at < 0 ? [...list, theirs] : list.with(at, theirs);
    if (own && keepBoth.has(key)) list = [...list, { ...own, id: newId(kind), name: freeName(list, own.name), aliases: undefined }];
  }
  return list;
}

/** What is saved here, with changes from the account. Throws when one of those can't be read. */
export function applyChanges(saved: Saved, changes: Changes): Saved {
  const sets = changeList("set", saved.library.vocabularies, changes, (v) => ({ ...v, signs: V.withRest(v.signs) }));
  const setup = changes.put.get(SETUP) as Setup | undefined;
  const mainId = [setup?.mainId, saved.library.mainId, sets[0]?.id].find((id) => sets.some((v) => v.id === id));
  const library: V.Library = mainId ? { ...saved.library, mainId, vocabularies: [...sets] } : V.createLibrary();
  return {
    library,
    sections: changeList("section", saved.sections, changes, upgradeSection),
    parts: changeList("part", saved.parts, changes, upgradePart),
    settings: setup ? sanitizeSettings({ ...saved.settings, ...travels(setup.settings) }) : saved.settings,
  };
}

/** A sign set nobody has done anything with, like the one the app starts with. */
export const isUnused = (v: V.Vocabulary) => v.signs.every((s) => isBuiltIn(s.id) && !sampleCount(s));
