// What is sounding, taken apart: by layer, by what each kind of stop silences, and saved as a
// section of the song.
import { PATTERN_LAYER, type Intent, type Layer, type PatternId, type StopIntent } from "../intents/intents";
import type { LoopLayer } from "../looper/phrase";
import { upgradePart, type Part, type PartKind } from "../rhythm/part";
import type { Meter } from "./meter";
import type { Progression } from "./progression";

export interface Playing {
  chord: Intent | null;
  progression: Progression | null;
  drone: boolean;
  droneNote: number | null;
  rhythms: PatternId[];
  parts: Part[];
  /** The layers of the loop made from what was played. */
  loop: readonly LoopLayer[];
}

/** How loud each kind of layer is, in percent of how it was written. */
export type Levels = Record<PartKind, number>;

/** What was playing when someone said "save this as the chorus". */
export interface Section {
  id: string;
  name: string;
  /** Names it used to have: they keep working, on signs too. */
  aliases?: string[];
  music: Playing;
  levels: Levels;
  meter: Meter;
}

const NO_CHORD = { chord: null, progression: null };
const NO_RHYTHM = { rhythms: [], parts: [] };
const NO_DRONE = { drone: false, droneNote: null };
const NO_LOOP = { loop: [] };

/** The part of the music this stop silences. */
export function silencedBy(p: Playing, stop: StopIntent): Playing {
  if (stop.type === "CHORD_OFF") return { ...p, ...NO_RHYTHM, ...NO_DRONE, ...NO_LOOP };
  if (stop.type === "RHYTHM_STOP") return { ...p, ...NO_CHORD, ...NO_DRONE, ...NO_LOOP };
  return p;
}

/** The part of the music this stop leaves playing. */
export function spared(p: Playing, stop: StopIntent): Playing {
  if (stop.type === "CHORD_OFF") return { ...p, ...NO_CHORD };
  if (stop.type === "RHYTHM_STOP") return { ...p, ...NO_RHYTHM };
  return { ...NO_CHORD, ...NO_RHYTHM, ...NO_DRONE, ...NO_LOOP };
}

/** "The drums" means everything a drummer's percussionist plays, built in or written. */
const covers = (layer: Layer, kind: PartKind) => layer === kind || (layer === "drums" && kind === "percussion");

/** One layer of the music, or null when it isn't playing. */
export function layerOf(p: Playing, layer: Layer): Playing | null {
  const of: Playing = {
    ...(layer === "chords" ? { chord: p.chord, progression: p.progression } : NO_CHORD),
    ...NO_DRONE,
    rhythms: p.rhythms.filter((id) => covers(layer, PATTERN_LAYER[id])),
    parts: p.parts.filter((x) => covers(layer, x.kind)),
    loop: layer === "loop" ? p.loop : [],
  };
  return of.chord || of.progression || of.rhythms.length || of.parts.length || of.loop.length ? of : null;
}

/** A section saved by an earlier version of the app. */
export const upgradeSection = (s: Section): Section => ({ ...s, music: { ...s.music, parts: s.music.parts.map(upgradePart), loop: s.music.loop ?? [] } });
