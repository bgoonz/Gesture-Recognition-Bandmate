// What a command to Kazoo changed, kept so that "undo" can put back that and nothing else.
import type { Run } from "../core/ai/assistant";
import { findAction } from "../core/controls/actions";
import type { Undoable } from "../core/controls/undo";
import type { PatternId } from "../core/intents/intents";
import type { HeldChord } from "../core/midi/engine";
import type { Levels, Section } from "../core/music/playing";
import type { LoopLayer } from "../core/looper/phrase";
import type { Progression } from "../core/music/progression";
import type { Part } from "../core/rhythm/part";
import { describeIntent } from "../core/intents/intents";
import { describeChange, sameChange } from "../core/signs/modifiers";
import type { Modifier, Sign } from "../core/signs/types";
import type { AppState } from "../state/store";

/** The music and the knobs. */
export interface Music {
  macros: number[];
  chord: HeldChord | null;
  progression: Progression | null;
  drone: boolean;
  rhythms: PatternId[];
  parts: Part[];
  levels: Levels;
  loop: readonly LoopLayer[];
}

/** `set`: the sign set it is in. Signs in two sets can have the same id. */
type SignPart = Pick<Sign, "id" | "name" | "aliases" | "intent" | "modifiers"> & { set: string };
/** A sign before and after a command. */
export interface SignChange {
  old: SignPart;
  new: SignPart;
}

/** The app before or after a command, apart from the controls: the gate keeps track of those. */
export interface Snapshot {
  music: Music;
  /** Of every sign set. */
  signs: SignPart[];
  view: Pick<AppState, "mode" | "settingsOpen" | "showIntents">;
  /** The sign set in use. */
  signSet: string;
  kept: readonly Part[];
  sections: readonly Section[];
}

/** Something saved that a command changed: what it was, or null when it is new. */
export interface Was<T> {
  id: string;
  was: T | null;
}

/** Everything one command changed, as it was before. */
export interface UndoEntry {
  settings: Undoable[];
  music: Music | null;
  /** It planned something over several bars. */
  planned: "silence" | "ramp" | null;
  signs: SignChange[];
  view: Snapshot["view"] | null;
  signSet: { old: string; new: string } | null;
  /** Kept parts and sections it added or changed. */
  kept: Was<Part>[];
  sections: Was<Section>[];
  /** Why parts of it can't be undone. */
  final: string[];
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
export const sameMusic = (a: Music, b: Music) => same(a, b);

const changed = <T extends { id: string }>(before: readonly T[], after: readonly T[]): Was<T>[] =>
  after.flatMap((x) => {
    const was = before.find((b) => b.id === x.id) ?? null;
    return same(was, x) ? [] : [{ id: x.id, was }];
  });

/** A saved list with those changes taken back. */
export const asTheyWere = <T extends { id: string }>(now: readonly T[], changes: readonly Was<T>[]): T[] =>
  now.flatMap((x) => {
    const change = changes.find((c) => c.id === x.id);
    return change ? (change.was ? [change.was] : []) : [x];
  });

/** What to put back for a command, or null when it changed nothing. */
export function undoFor(before: Snapshot, after: Snapshot, { changes, did }: Run): UndoEntry | null {
  const newSet = before.signSet !== after.signSet;
  const planned = did.includes("ramp_knob") ? "ramp" : did.some((d) => d === "drop_out" || d === "fade_out") ? "silence" : null;
  // A ramp moves its knob later, and a new time signature also rewrites the beat that is playing.
  const music = !sameMusic(before.music, after.music) || planned === "ramp" || changes.some((c) => c.control === "time_signature");
  const entry: UndoEntry = {
    settings: changes,
    music: music ? before.music : null,
    planned,
    signs: before.signs.flatMap((b) => after.signs.filter((s) => s.id === b.id && s.set === b.set && !same(s, b)).map((s) => ({ old: b, new: s }))),
    view: same(before.view, after.view) ? null : before.view,
    signSet: newSet ? { old: before.signSet, new: after.signSet } : null,
    kept: changed(before.kept, after.kept),
    sections: changed(before.sections, after.sections),
    final: did.flatMap((d) => findAction(d)?.final ?? []),
  };
  const { settings, signs, view, signSet, kept, sections, final } = entry;
  return music || settings.length || planned || signs.length || view || signSet || kept.length || sections.length || final.length ? entry : null;
}

/** A sign with a command's change taken back. What was recorded or changed on it since then stays. */
export function signBack(signs: readonly Sign[], change: SignChange): { sign: Sign; said: string } | null {
  const now = signs.find((s) => s.id === change.old.id);
  if (!now) return null; // deleted since
  const { old, new: made } = change;
  const sign = { ...now };
  const said: string[] = [];
  if (old.name !== made.name) {
    Object.assign(sign, { name: old.name, aliases: old.aliases });
    said.push(`${made.name} is ${old.name} again`);
  }
  if (!same(old.intent, made.intent)) {
    sign.intent = old.intent;
    said.push(`${sign.name}: ${describeIntent(old.intent)} again`);
  }
  if (!same(old.modifiers, made.modifiers)) {
    const [was, then] = [old.modifiers ?? [], made.modifiers ?? []];
    const find = (list: readonly Modifier[], { id }: Modifier) => list.find((m) => m.id === id);
    const kept = (now.modifiers ?? []).flatMap((m) => {
      const [before, after] = [find(was, m), find(then, m)];
      if (after && !before) { // it was added
        if (!m.takes.length) return said.push(`${sign.name} no longer has the modifier ${describeChange(m.change)}`), [];
        said.push(`${sign.name} keeps the modifier ${describeChange(m.change)}, because you recorded it`);
      }
      if (!before || !after || sameChange(before.change, after.change)) return [m];
      said.push(`${sign.name} with its modifier: ${describeChange(before.change)} again`);
      return [{ ...m, change: before.change, shared: before.shared }];
    });
    for (const [at, m] of was.entries()) {
      if (find(then, m) || find(kept, m)) continue;
      kept.splice(at, 0, m); // it was removed
      said.push(`${sign.name} has its modifier ${describeChange(m.change)} again`);
    }
    sign.modifiers = kept;
  }
  return { sign, said: said.join("; ") };
}
