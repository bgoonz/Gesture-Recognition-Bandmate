// What a sign did, in two or three words: "Congas in", "Drone off", "G". The same sign can mean
// in or out, so this compares what was playing before with what is playing after.
import type { Playing } from "../music/playing";
import { TONICS } from "../music/theory";
import type { Part } from "../rhythm/part";
import { PATTERN_LABELS, type Intent, type RhythmIntent } from "./intents";

export interface OutcomeContext {
  before: Playing | null;
  after: Playing | null;
  /** The name of the chord that was asked for. */
  chord: string | null;
  /** Paused by the Stop sign, before and after. */
  wasPaused: boolean;
  isPaused: boolean;
}

/** A longer name can't be read at a glance: say what kind of part it is instead. */
const LONGEST_NAME = 18;
const KIND_LABELS = { drums: "Drums", percussion: "Percussion", bass: "Bass", riff: "Riff" } as const;

const capital = (s: string) => s[0].toUpperCase() + s.slice(1);
const partName = (p: Part) => (p.name && p.name.length <= LONGEST_NAME ? capital(p.name) : KIND_LABELS[p.kind]);
const rhythmName = (r: RhythmIntent) => (r.type === "RHYTHM_TOGGLE" ? PATTERN_LABELS[r.pattern] : partName(r.part));

/** The rhythms, parts and chord loop in `a` that aren't in `b`. */
function onlyIn(a: Playing | null, b: Playing | null): string[] {
  if (!a) return [];
  return [
    ...a.rhythms.filter((id) => !b?.rhythms.includes(id)).map((id) => PATTERN_LABELS[id]),
    ...a.parts.filter((p) => !b?.parts.some((x) => x.id === p.id)).map(partName),
    ...(a.progression && !b?.progression ? ["Chord loop"] : []),
    ...(a.loop.length && !b?.loop.length ? ["Your loop"] : []),
  ];
}

const list = (names: string[]) => names.map((n, i) => (i ? n.toLowerCase() : n)).join(" + ");

/** Null when it did nothing. */
export function outcomeOf(intent: Intent, c: OutcomeContext): string | null {
  switch (intent.type) {
    case "NONE": return null;
    case "SET_CHORD":
    case "PLAY_CHORD":
    case "PLAY_NOTES": return c.chord;
    // These say it in a caption: how much is looping, which section, or why nothing happens.
    case "NEXT_SECTION":
    case "LOOP_THAT":
    case "LOOP_LESS": return null;
    case "CHORD_OFF": return "Chord off";
    case "RHYTHM_STOP": return "Rhythms out";
    case "STOP_ALL": return "All stopped";
    case "STOP_FOR": return outcomeOf(intent.what, c);
    case "PAUSE": return c.isPaused ? "Paused" : c.wasPaused ? "Carrying on" : null;
    case "LOUDNESS": return intent.by > 0 ? "Louder" : "Quieter";
    case "SET_SCENE": return `Scene ${intent.scene}`;
    case "PLAY_ONLY": return `Only ${rhythmName(intent.what).toLowerCase()}`;
    case "PLAY_SECTION": return c.after ? capital(intent.name) : null;
    case "DRONE_NOTE":
    case "DRONE_TOGGLE": {
      if (!c.after?.drone) return "Drone off";
      const { droneNote } = c.after;
      return droneNote === null ? "Drone on" : `${TONICS[droneNote]} drone on`;
    }
    default: {
      const came = onlyIn(c.after, c.before);
      if (came.length) return `${list(came)} in`;
      const went = onlyIn(c.before, c.after);
      return went.length ? `${list(went)} out` : null;
    }
  }
}
