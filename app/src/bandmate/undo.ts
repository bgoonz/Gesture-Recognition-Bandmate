// What a command to Kazoo changed, kept so that "undo" can put back that and nothing else.
import type { Run } from "../core/ai/assistant";
import { findAction } from "../core/controls/actions";
import type { Undoable } from "../core/controls/undo";
import type { PatternId } from "../core/intents/intents";
import type { HeldChord } from "../core/midi/engine";
import type { Levels, Section } from "../core/music/playing";
import type { Progression } from "../core/music/progression";
import type { Part } from "../core/rhythm/part";
import type { Sign } from "../core/signs/types";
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
}

type SignBefore = Pick<Sign, "id" | "name" | "aliases" | "intent" | "modifiers">;

/** The app before or after a command, apart from the controls: the gate keeps track of those. */
export interface Snapshot {
  music: Music;
  signs: SignBefore[];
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
  signs: SignBefore[];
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
    // Another sign set has other signs; those weren't changed.
    signs: newSet ? [] : before.signs.filter((b) => after.signs.some((s) => s.id === b.id && !same(s, b))),
    view: same(before.view, after.view) ? null : before.view,
    signSet: newSet ? { old: before.signSet, new: after.signSet } : null,
    kept: changed(before.kept, after.kept),
    sections: changed(before.sections, after.sections),
    final: did.flatMap((d) => findAction(d)?.final ?? []),
  };
  const { settings, signs, view, signSet, kept, sections, final } = entry;
  return music || settings.length || planned || signs.length || view || signSet || kept.length || sections.length || final.length ? entry : null;
}
