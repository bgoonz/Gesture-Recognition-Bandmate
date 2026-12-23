// What is sounding, and which part of it each kind of stop silences.
import type { Intent, PatternId, StopIntent } from "../core/intents/intents";
import type { Progression } from "../core/music/progression";
import type { Part } from "../core/rhythm/part";

export interface Playing {
  chord: Intent | null;
  progression: Progression | null;
  drone: boolean;
  droneNote: number | null;
  rhythms: PatternId[];
  parts: Part[];
}

const NO_CHORD = { chord: null, progression: null };
const NO_RHYTHM = { rhythms: [], parts: [] };
const NO_DRONE = { drone: false, droneNote: null };

/** The part of the music this stop silences. */
export function silencedBy(p: Playing, stop: StopIntent): Playing {
  if (stop.type === "CHORD_OFF") return { ...p, ...NO_RHYTHM, ...NO_DRONE };
  if (stop.type === "RHYTHM_STOP") return { ...p, ...NO_CHORD, ...NO_DRONE };
  return p;
}

/** The part of the music this stop leaves playing. */
export function spared(p: Playing, stop: StopIntent): Playing {
  if (stop.type === "CHORD_OFF") return { ...p, ...NO_CHORD };
  if (stop.type === "RHYTHM_STOP") return { ...p, ...NO_RHYTHM };
  return { ...NO_CHORD, ...NO_RHYTHM, ...NO_DRONE };
}
