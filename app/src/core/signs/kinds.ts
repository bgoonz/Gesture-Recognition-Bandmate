// The kinds of thing a sign can do, as the player sees them: the first question in the editor,
// and the headings of the cheat sheet.
import { describeIntent, INTENT_CHOICES, sameIntent, type ChoiceMenu, type Intent } from "../intents/intents";
import { diatonicChord, type Mode } from "../music/theory";
import { kindOf } from "./modifiers";
import { REST_ID, sampleCount, type Sign } from "./types";

export const ACTION_KINDS: readonly { id: ChoiceMenu; label: string; heading: string }[] = [
  { id: "chord", label: "Chord", heading: "Chords" },
  { id: "tone", label: "Drone", heading: "Drones" },
  { id: "loop", label: "Chord loop", heading: "Chord loops" },
  { id: "rhythm", label: "Rhythm", heading: "Rhythms" },
  { id: "stop", label: "Stop", heading: "Stop" },
  { id: "scene", label: "Scene", heading: "Song sections" },
  { id: "volume", label: "Volume", heading: "Volume" },
];

/** Which kind an action is; null when the sign does nothing yet. */
export function actionKind(intent: Intent): ChoiceMenu | null {
  if (intent.type === "PLAY_SECTION" || intent.type === "NEXT_SECTION") return "scene";
  if (intent.type === "LOUDNESS") return "volume";
  if (intent.type === "LOOP_THAT" || intent.type === "LOOP_LESS") return "loop";
  return kindOf(intent);
}

export interface Key {
  tonic: string;
  mode: Mode;
  sevenths: boolean;
}

/** What a sign does in as few words as possible, under a heading that says the kind: "IV, G" in D. */
export function shortAction(intent: Intent, { tonic, mode, sevenths }: Key): string {
  switch (intent.type) {
    case "SET_CHORD": {
      const { numeral, name } = diatonicChord(tonic, mode, intent.degree, { sevenths });
      return `${numeral}, ${name}`;
    }
    case "PLAY_CHORD":
    case "PLAY_NOTES":
      return describeIntent(intent).replace(/^chord /, "");
    case "PLAY_SECTION":
      return intent.name;
    case "PART_TOGGLE":
      return intent.part.name;
    case "PAUSE":
      return "Pause, then carry on";
    default:
      return INTENT_CHOICES.find((c) => sameIntent(c.intent, intent))?.label ?? describeIntent(intent);
  }
}

/** The recorded signs under the kind of thing they do; chords of the key in order, I to VII. */
export function signsByKind(signs: readonly Sign[]): { heading: string; signs: Sign[] }[] {
  const taught = signs.filter((s) => s.id !== REST_ID && sampleCount(s) > 0);
  const degree = ({ intent }: Sign) => (intent.type === "SET_CHORD" ? intent.degree : 7);
  const groups = ACTION_KINDS.map(({ id, heading }) => ({ heading, signs: taught.filter((s) => actionKind(s.intent) === id).sort((a, b) => degree(a) - degree(b)) }));
  return [...groups, { heading: "Other", signs: taught.filter((s) => !actionKind(s.intent)) }].filter((g) => g.signs.length);
}
