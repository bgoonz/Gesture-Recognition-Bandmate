// What a sign (or a pad, a key, or Kazoo) can do. One list feeds the Train menu, the cheat
// sheet, the Play table and the AI tools.
import { NAMED_PROGRESSIONS, type Progression } from "../music/progression";
import type { Part } from "../rhythm/part";
import { ROMAN } from "../music/theory";

export const PATTERN_IDS = ["shaker", "congas", "bassGroove", "arp"] as const;
export type PatternId = (typeof PATTERN_IDS)[number];

export type Intent =
  | { type: "SET_CHORD"; degree: number }
  | { type: "CHORD_OFF" }
  | { type: "DRONE_TOGGLE" }
  | { type: "STOP_ALL" }
  /** The Stop sign: stop what's playing, keep it in mind; again, play it again from the next bar. */
  | { type: "PAUSE" }
  | { type: "SET_SCENE"; scene: number }
  | { type: "RHYTHM_TOGGLE"; pattern: PatternId }
  | { type: "PART_TOGGLE"; part: Part }
  | { type: "RHYTHM_STOP" }
  | { type: "PROGRESSION_TOGGLE"; progression: Progression }
  | { type: "NONE" };

export const PATTERN_LABELS: Record<PatternId, string> = { shaker: "Shaker", congas: "Congas", bassGroove: "Bass groove", arp: "Arpeggio" };

/** "I V VI IV"; a chord held for several bars shows as "I×4". */
export function romanProgression(p: Progression, numeral = (degree: number): string => ROMAN[degree]): string {
  return p.map((s) => numeral(s.degree) + (s.bars > 1 ? `×${s.bars}` : "")).join(" ");
}

export const INTENT_CHOICES: { label: string; intent: Intent }[] = [
  ...ROMAN.map((r, i) => ({ label: `Chord ${r}`, intent: { type: "SET_CHORD", degree: i } as Intent })),
  { label: "Chord off", intent: { type: "CHORD_OFF" } },
  { label: "Drone on/off", intent: { type: "DRONE_TOGGLE" } },
  { label: "Stop all (panic)", intent: { type: "STOP_ALL" } },
  ...PATTERN_IDS.map((p) => ({ label: `Rhythm on/off: ${PATTERN_LABELS[p]}`, intent: { type: "RHYTHM_TOGGLE", pattern: p } as Intent })),
  ...Object.values(NAMED_PROGRESSIONS).map((p) => ({ label: `Chord loop on/off: ${romanProgression(p.major)}`, intent: { type: "PROGRESSION_TOGGLE", progression: p.major } as Intent })),
  { label: "Stop all rhythms", intent: { type: "RHYTHM_STOP" } },
  ...[1, 2, 3, 4, 5, 6, 7, 8].map((n) => ({ label: `Song section / scene ${n} (DAW)`, intent: { type: "SET_SCENE", scene: n } as Intent })),
];

/** The four macro knobs (CC 20 to 23 on the control channel). Height and tilt can each drive one. */
export const KNOBS = ["Intensity", "Brightness", "Space", "Movement"] as const;

export const sameIntent = (a: Intent, b: Intent) => JSON.stringify(a) === JSON.stringify(b);
export const intentIndex = (intent: Intent) => INTENT_CHOICES.findIndex((c) => sameIntent(c.intent, intent));

/** Chord signs also steer the knobs with height and tilt while held. */
export const isContinuous = (intent: Intent | undefined) => intent?.type === "SET_CHORD";

export function describeIntent(intent: Intent | undefined): string {
  if (!intent) return "nothing";
  switch (intent.type) {
    case "SET_CHORD":
      return `chord ${ROMAN[intent.degree]}`;
    case "CHORD_OFF":
      return "chord off";
    case "DRONE_TOGGLE":
      return "drone on/off";
    case "STOP_ALL":
      return "stop all";
    case "PAUSE":
      return "pause / carry on";
    case "SET_SCENE":
      return `scene ${intent.scene} (DAW)`;
    case "RHYTHM_TOGGLE":
      return `rhythm on/off: ${PATTERN_LABELS[intent.pattern].toLowerCase()}`;
    case "PART_TOGGLE":
      return `part on/off: ${intent.part.name}`;
    case "PROGRESSION_TOGGLE":
      return `chord loop on/off: ${romanProgression(intent.progression)}`;
    case "RHYTHM_STOP":
      return "stop rhythms";
    case "NONE":
      return "nothing (rest)";
  }
}
