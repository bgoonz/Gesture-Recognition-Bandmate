// What modifiers do: which ones fit a sign, and what the sign does once modified. The choices
// always follow from what the sign itself does: a chord sign offers chord changes, a stop other stops.
import { barCount, CHANGE_LABELS, CHOICE_MENUS, describeIntent, INTENT_CHOICES, sameIntent, type Intent, type RhythmIntent, type StopIntent } from "../intents/intents";
import { CHORD_CHANGES, type ChordChange } from "../music/theory";
import { newId, REST_ID, type Modifier, type Sign } from "./types";

export type Change =
  /** Chord signs: the same chord with another quality. */
  | { type: "CHORD"; to: ChordChange }
  /** Rhythm signs: this one, and the other rhythms stop. */
  | { type: "ONLY" }
  /** Stop signs: what it stopped comes back by itself. */
  | { type: "BACK_IN"; bars: number }
  /** Another action of the same kind instead: another stop, scene, drone, loop or rhythm. */
  | { type: "INSTEAD"; intent: Intent };

export type SignKind = "chord" | "rhythm" | "tone" | "loop" | "stop" | "scene";

const isRhythm = (i: Intent): i is RhythmIntent => i.type === "RHYTHM_TOGGLE" || i.type === "PART_TOGGLE";
export const isStop = (i: Intent): i is StopIntent => i.type === "PAUSE" || i.type === "CHORD_OFF" || i.type === "RHYTHM_STOP" || i.type === "STOP_ALL";

/** What a sign is about; null when it plays nothing yet. */
export function kindOf(intent: Intent): SignKind | null {
  if (isRhythm(intent)) return "rhythm";
  if (isStop(intent)) return "stop";
  switch (intent.type) {
    case "LAYER_TOGGLE":
      return "rhythm";
    case "SET_CHORD":
    case "PLAY_CHORD":
      return "chord";
    case "DRONE_NOTE":
    case "DRONE_TOGGLE":
      return "tone";
    case "PROGRESSION_TOGGLE":
      return "loop";
    case "SET_SCENE":
      return "scene";
    default:
      return null;
  }
}

/** Changes that mean the same on every sign of the kind. */
const RELATIVE: Record<SignKind, Change[]> = {
  chord: CHORD_CHANGES.map((to) => ({ type: "CHORD", to })),
  rhythm: [{ type: "ONLY" }],
  stop: [1, 2, 4, 8].map((bars) => ({ type: "BACK_IN", bars })),
  tone: [],
  loop: [],
  scene: [],
};

/** Everything a modifier on a sign with this action can do. */
export function changesFor(intent: Intent): Change[] {
  const kind = kindOf(intent);
  if (!kind) return [];
  // Another chord is another sign, not a change to this one.
  const others = kind === "chord" ? [] : CHOICE_MENUS[kind].flatMap((g) => g.choices).map((c): Change => ({ type: "INSTEAD", intent: c.intent }));
  return [...RELATIVE[kind], ...others].filter((c) => modifiedIntent(intent, c));
}

const STOP_LABELS: Record<StopIntent["type"], string> = { PAUSE: "pause", CHORD_OFF: "stop only the chord", RHYTHM_STOP: "stop only the rhythms", STOP_ALL: "stop everything for good (panic)" };

export function describeChange(c: Change): string {
  switch (c.type) {
    case "CHORD":
      return CHANGE_LABELS[c.to];
    case "ONLY":
      return "only this one";
    case "BACK_IN":
      return `back in after ${barCount(c.bars)}`;
    case "INSTEAD": {
      const { intent } = c;
      if (isStop(intent)) return STOP_LABELS[intent.type];
      return `${INTENT_CHOICES.find((x) => sameIntent(x.intent, intent))?.label ?? describeIntent(intent)} instead`;
    }
  }
}

export const sameChange = (a: Change, b: Change) => JSON.stringify(a) === JSON.stringify(b);

/** What a sign with this action does once modified; null when the modifier means nothing on it. */
export function modifiedIntent(intent: Intent, change: Change): Intent | null {
  switch (change.type) {
    case "CHORD":
      return intent.type === "SET_CHORD" || intent.type === "PLAY_CHORD" ? { ...intent, change: change.to } : null;
    case "ONLY":
      return isRhythm(intent) ? { type: "PLAY_ONLY", what: intent } : null;
    case "BACK_IN": // "for good" can't come back
      return isStop(intent) && intent.type !== "STOP_ALL" ? { type: "STOP_FOR", what: intent, bars: change.bars } : null;
    case "INSTEAD":
      return kindOf(change.intent) === kindOf(intent) && !sameIntent(change.intent, intent) ? change.intent : null;
  }
}

/** Another action belongs to one sign; the other changes can work on every sign of the kind. */
export const canShare = (change: Change) => change.type !== "INSTEAD";

/** The modifiers that work on a sign: its own, then those shared by other signs, unless it has its own for that change. */
export function modifiersFor(signs: readonly Sign[], sign: Sign): Modifier[] {
  if (sign.id === REST_ID) return [];
  const own = sign.modifiers ?? [];
  const shared = signs
    .filter((s) => s.id !== sign.id)
    .flatMap((s) => s.modifiers ?? [])
    .filter((m) => m.shared && canShare(m.change) && !own.some((o) => sameChange(o.change, m.change)));
  return [...own, ...shared].filter((m) => modifiedIntent(sign.intent, m.change));
}

/** An on/off sign that already acted can be switched back by doing it again. */
export function canTakeBack(intent: Intent): boolean {
  const kind = kindOf(intent);
  return kind === "rhythm" || kind === "tone" || kind === "loop";
}

/** A new, unrecorded modifier: `wanted`, or the first change this sign has no modifier for yet. Null when the sign does nothing to change. */
export function newModifier(signs: readonly Sign[], sign: Sign, wanted?: Change): Modifier | null {
  const used = modifiersFor(signs, sign);
  const choices = changesFor(sign.intent);
  if (!choices.length) return null;
  const change = wanted ?? choices.find((c) => !used.some((m) => sameChange(m.change, c))) ?? choices[0];
  return { id: newId("m"), change, takes: [], leaving: [], shared: canShare(change) };
}
