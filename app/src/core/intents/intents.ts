// What a sign (or a pad, a key, or Kazoo) can do. One list feeds the Train menu, the cheat
// sheet, the Play table and the AI tools.
import { NAMED_PROGRESSIONS, type Progression, type ProgressionStep } from "../music/progression";
import { exactChord, type ExactNotes } from "../music/exactChord";
import type { Part } from "../rhythm/part";
import type { HeldChord } from "../midi/engine";
import { ROMAN, TONICS, type ChordChange, type Mode } from "../music/theory";

export const PATTERN_IDS = ["shaker", "congas", "bassGroove", "arp"] as const;
export type PatternId = (typeof PATTERN_IDS)[number];

export type RhythmIntent = { type: "RHYTHM_TOGGLE"; pattern: PatternId } | { type: "PART_TOGGLE"; part: Part };

/** The layers of the music, as a player names them. */
export const LAYERS = ["drums", "percussion", "bass", "riff", "chords", "loop"] as const;
export type Layer = (typeof LAYERS)[number];
/** The layer each built-in rhythm belongs to. */
export const PATTERN_LAYER = { shaker: "percussion", congas: "percussion", bassGroove: "bass", arp: "riff" } as const satisfies Record<PatternId, Layer>;

/** What each stop silences: PAUSE and STOP_ALL everything, the others only the chord or only the rhythms. */
export type StopIntent = { type: "PAUSE" } | { type: "CHORD_OFF" } | { type: "RHYTHM_STOP" } | { type: "STOP_ALL" };

/** `change` on a chord comes from a modifier: the same chord with another quality. */
export type Intent =
  | { type: "SET_CHORD"; degree: number; change?: ChordChange }
  /** A chord by name (D, Bm…): stays the same whatever the key. root is a pitch class 0..11. */
  | { type: "PLAY_CHORD"; root: number; quality: Mode; change?: ChordChange }
  /** A chord by its exact notes, picked on a keyboard in Train. */
  | ({ type: "PLAY_NOTES"; change?: ChordChange } & ExactNotes)
  /** Drone on one note (a pitch class 0..11); the same sign again stops it. */
  | { type: "DRONE_NOTE"; note: number }
  | { type: "DRONE_TOGGLE" }
  /** PAUSE is the Stop sign: stop what's playing, keep it in mind; again, play it again from the next bar. */
  | StopIntent
  /** A stop that ends by itself: what it silenced comes back in after `bars` bars. */
  | { type: "STOP_FOR"; what: StopIntent; bars: number }
  | { type: "SET_SCENE"; scene: number }
  | RhythmIntent
  /** Mute a layer, whatever it is playing; again, bring back what was muted. */
  | { type: "LAYER_TOGGLE"; layer: Layer }
  /** A saved section of the song, by name, so that saving it again changes what the sign plays. */
  | { type: "PLAY_SECTION"; name: string }
  /** The saved section after the one that plays; after the last one, the first. */
  | { type: "NEXT_SECTION" }
  /** This rhythm or part and no other. */
  | { type: "PLAY_ONLY"; what: RhythmIntent }
  | { type: "PROGRESSION_TOGGLE"; progression: Progression }
  /** Everything louder or quieter by one step, as "louder" does by voice. */
  | { type: "LOUDNESS"; by: number }
  /** Repeat the chords that were just played, or add them to the loop. bars: how much of it; left out, the app works it out. */
  | { type: "LOOP_THAT"; bars?: number }
  /** Take the newest layer off the loop. */
  | { type: "LOOP_LESS" }
  | { type: "NONE" };

export const PATTERN_LABELS: Record<PatternId, string> = { shaker: "Shaker", congas: "Congas", bassGroove: "Bass groove", arp: "Arpeggio" };

const loopChordName = (s: ProgressionStep) => ("notes" in s ? exactChord(s).name : "degree" in s ? ROMAN[s.degree] : s.quality === "major" ? TONICS[s.root] : minorName(s.root));

/** "I V VI IV", with chords by name as "G" or "Bm"; a chord held for several bars shows as "I×4". */
export function romanProgression(p: Progression, name: (s: ProgressionStep) => string = loopChordName): string {
  return p.map((s) => name(s) + (s.bars > 1 ? `×${s.bars}` : "")).join(" ");
}

export interface IntentChoice {
  label: string;
  intent: Intent;
}
export interface ChoiceGroup {
  label: string;
  choices: IntentChoice[];
}

/** One step louder or quieter, on the Intensity knob (0 to 127). */
export const LOUDNESS_STEP = 25;

const minorName = (pc: number) => `${TONICS[pc]}m`;

/**
 * What a sign can play, by kind: the editor asks for the kind first, then for one of its choices.
 * Chords: by name, major and minor (the same whatever the key), plus "in the key" chords that
 * follow the key setting. Tones: a drone on one note.
 */
export const CHOICE_MENUS = {
  chord: [
    { label: "Major", choices: TONICS.map((t, pc) => ({ label: t, intent: { type: "PLAY_CHORD", root: pc, quality: "major" } as Intent })) },
    { label: "Minor", choices: TONICS.map((_, pc) => ({ label: minorName(pc), intent: { type: "PLAY_CHORD", root: pc, quality: "minor" } as Intent })) },
    { label: "In the key (follows the key setting)", choices: ROMAN.map((r, i) => ({ label: `Chord ${r}`, intent: { type: "SET_CHORD", degree: i } as Intent })) },
  ],
  tone: [
    { label: "Drone on one note", choices: TONICS.map((t, pc) => ({ label: `${t} drone`, intent: { type: "DRONE_NOTE", note: pc } as Intent })) },
    { label: "Follows the key", choices: [{ label: "Key drone (note + fifth) on/off", intent: { type: "DRONE_TOGGLE" } as Intent }] },
  ],
  loop: [
    { label: "Chord loops (on/off)", choices: Object.values(NAMED_PROGRESSIONS).map((p) => ({ label: `Loop ${romanProgression(p.major)}`, intent: { type: "PROGRESSION_TOGGLE", progression: p.major } as Intent })) },
    {
      label: "Loop what you play",
      choices: [
        { label: "Loop what I just played", intent: { type: "LOOP_THAT" } as Intent },
        ...[2, 4, 8].map((bars) => ({ label: `Loop the last ${bars} bars`, intent: { type: "LOOP_THAT", bars } as Intent })),
        { label: "Take off the last loop layer", intent: { type: "LOOP_LESS" } as Intent },
      ],
    },
  ],
  rhythm: [
    { label: "Rhythms (on/off)", choices: PATTERN_IDS.map((p) => ({ label: PATTERN_LABELS[p], intent: { type: "RHYTHM_TOGGLE", pattern: p } as Intent })) },
    { label: "Mute a layer / bring it back", choices: LAYERS.map((layer) => ({ label: `Mute the ${layer}`, intent: { type: "LAYER_TOGGLE", layer } as Intent })) },
  ],
  stop: [
    {
      label: "Stop",
      choices: [
        { label: "Chord off", intent: { type: "CHORD_OFF" } as Intent },
        { label: "Stop all rhythms", intent: { type: "RHYTHM_STOP" } as Intent },
        { label: "Stop all (panic)", intent: { type: "STOP_ALL" } as Intent },
      ],
    },
  ],
  scene: [
    { label: "Your saved sections", choices: [{ label: "Next section", intent: { type: "NEXT_SECTION" } as Intent }] },
    { label: "Song sections (Logic scenes)", choices: [1, 2, 3, 4, 5, 6, 7, 8].map((n) => ({ label: `Scene ${n}`, intent: { type: "SET_SCENE", scene: n } as Intent })) },
  ],
  volume: [
    {
      label: "The whole band, one step each time",
      choices: [
        { label: "Quieter", intent: { type: "LOUDNESS", by: -LOUDNESS_STEP } as Intent },
        { label: "Louder", intent: { type: "LOUDNESS", by: LOUDNESS_STEP } as Intent },
      ],
    },
  ],
} satisfies Record<string, ChoiceGroup[]>;

export type ChoiceMenu = keyof typeof CHOICE_MENUS;

/** Every choice, in one list (the menus flattened). */
export const INTENT_CHOICES: IntentChoice[] = Object.values(CHOICE_MENUS).flatMap((groups) => groups.flatMap((g) => g.choices));

/** Which menu an action belongs to. */
export function menuOf(intent: Intent): ChoiceMenu | null {
  for (const [menu, groups] of Object.entries(CHOICE_MENUS) as [ChoiceMenu, ChoiceGroup[]][]) {
    if (groups.some((g) => g.choices.some((c) => sameIntent(c.intent, intent)))) return menu;
  }
  return null;
}

/** The four macro knobs (CC 20 to 23 on the control channel). Height and tilt can each drive one. */
export const KNOBS = ["Intensity", "Brightness", "Space", "Movement"] as const;

/** What height and tilt can steer: a knob, or how loud the layer is that came in last. */
export const HAND_KNOBS = [...KNOBS, "Newest layer"] as const;
export const NEWEST_LAYER = KNOBS.length;

export const sameIntent = (a: Intent, b: Intent) => JSON.stringify(a) === JSON.stringify(b);
export const intentIndex = (intent: Intent) => INTENT_CHOICES.findIndex((c) => sameIntent(c.intent, intent));

type ChordIntent = Extract<Intent, { type: "SET_CHORD" | "PLAY_CHORD" | "PLAY_NOTES" }>;
export const isChord = (intent: Intent | null | undefined): intent is ChordIntent => intent?.type === "SET_CHORD" || intent?.type === "PLAY_CHORD" || intent?.type === "PLAY_NOTES";

/** The chord of such an action, as the engine is asked for it; and the action for a chord (null: chord off). */
export function chordOf(intent: ChordIntent): HeldChord {
  const { change } = intent;
  const chord = intent.type === "SET_CHORD" ? { degree: intent.degree } : intent.type === "PLAY_CHORD" ? { root: intent.root, quality: intent.quality } : { notes: intent.notes, ...(intent.bass !== undefined && { bass: intent.bass }) };
  return { ...chord, ...(change && { change }) };
}
export const chordIntent = (c: HeldChord | null): Intent =>
  c === null ? { type: "CHORD_OFF" } : "notes" in c ? { type: "PLAY_NOTES", ...c } : "degree" in c ? { type: "SET_CHORD", ...c } : { type: "PLAY_CHORD", ...c };

/** Chord signs also steer the knobs with height and tilt while held. */
export const isContinuous = (intent: Intent | undefined) => isChord(intent);

/** What each chord change is called on screen. */
export const CHANGE_LABELS: Record<ChordChange, string> = {
  swap: "swap major / minor", minor: "minor", major: "major", augmented: "augmented", diminished: "diminished", seventh: "seventh",
};
const changed = (change?: ChordChange) => (change ? `, ${CHANGE_LABELS[change]}` : "");

export const barCount = (n: number) => `${n} bar${n === 1 ? "" : "s"}`;

export function describeIntent(intent: Intent | undefined): string {
  if (!intent) return "nothing";
  switch (intent.type) {
    case "SET_CHORD":
      return `chord ${ROMAN[intent.degree]}${changed(intent.change)}`;
    case "PLAY_CHORD":
      return `chord ${intent.quality === "major" ? TONICS[intent.root] : minorName(intent.root)}${changed(intent.change)}`;
    case "PLAY_NOTES":
      return `chord ${exactChord(intent).name} (exact notes)${changed(intent.change)}`;
    case "DRONE_NOTE":
      return `drone on ${TONICS[intent.note]}`;
    case "CHORD_OFF":
      return "chord off";
    case "DRONE_TOGGLE":
      return "drone on/off";
    case "STOP_ALL":
      return "stop all";
    case "PAUSE":
      return "pause / carry on";
    case "SET_SCENE":
      return `scene ${intent.scene} (Logic)`;
    case "RHYTHM_TOGGLE":
      return `rhythm on/off: ${PATTERN_LABELS[intent.pattern].toLowerCase()}`;
    case "PART_TOGGLE":
      return `part on/off: ${intent.part.name}`;
    case "LAYER_TOGGLE":
      return `mute / bring back: ${intent.layer}`;
    case "PLAY_SECTION":
      return `section: ${intent.name}`;
    case "NEXT_SECTION":
      return "next section";
    case "PROGRESSION_TOGGLE":
      return `chord loop on/off: ${romanProgression(intent.progression)}`;
    case "LOUDNESS":
      return intent.by < 0 ? "quieter" : "louder";
    case "LOOP_THAT":
      return intent.bars ? `loop the last ${barCount(intent.bars)}` : "loop what I just played";
    case "LOOP_LESS":
      return "take off the last loop layer";
    case "RHYTHM_STOP":
      return "stop rhythms";
    case "STOP_FOR":
      return `${describeIntent(intent.what)}, back in after ${barCount(intent.bars)}`;
    case "PLAY_ONLY":
      return `only ${intent.what.type === "RHYTHM_TOGGLE" ? PATTERN_LABELS[intent.what.pattern].toLowerCase() : intent.what.part.name}`;
    case "NONE":
      return "nothing (rest)";
  }
}
