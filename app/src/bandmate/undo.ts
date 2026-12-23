// What a command to Kazoo changed, kept so that "undo" can put back that and nothing else.
import type { Run } from "../core/ai/assistant";
import { findAction } from "../core/controls/actions";
import type { Undoable } from "../core/controls/undo";
import type { PatternId } from "../core/intents/intents";
import type { HeldChord } from "../core/midi/engine";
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
}

type SignBefore = Pick<Sign, "id" | "name" | "aliases" | "intent" | "modifiers">;

/** The app before or after a command, apart from the controls: the gate keeps track of those. */
export interface Snapshot {
  music: Music;
  signs: SignBefore[];
  view: Pick<AppState, "mode" | "settingsOpen" | "showIntents">;
  /** The sign set in use. */
  signSet: string;
  /** The kept parts. */
  kept: string[];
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
  /** Parts it kept. */
  kept: string[];
  /** Why parts of it can't be undone. */
  final: string[];
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
export const sameMusic = (a: Music, b: Music) => same(a, b);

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
    kept: after.kept.filter((id) => !before.kept.includes(id)),
    final: did.flatMap((d) => findAction(d)?.final ?? []),
  };
  const { settings, signs, view, signSet, kept, final } = entry;
  return music || settings.length || planned || signs.length || view || signSet || kept.length || final.length ? entry : null;
}
