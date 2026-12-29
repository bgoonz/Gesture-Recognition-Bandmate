// Ideas for hand shapes, for someone who doesn't want to invent them: number shapes for chords,
// and cues that several kinds of bands share (docs/research/asl-music-communication.md).
// They are never built in: picking one names a sign and fills in what it does, and it does
// nothing until the player records it. Not called ASL on screen: no Deaf signer has checked them.
import { LOUDNESS_STEP, type Intent } from "../intents/intents";
import type { Section } from "../music/playing";
import { spokenKey } from "./names";
import { newId, STOP_ID, type Feature, type Sign } from "./types";

export interface Suggestion {
  id: string;
  group: "Numbers for chords" | "Band cues";
  /** What the sign is called once it is added. */
  name: string;
  /** Other things Kazoo understands it by. */
  aliases?: string[];
  /** How to make it. */
  how: string;
  /** What to watch out for. */
  care?: string;
  /** The built-in sign to record it on, instead of a new one. */
  builtIn?: typeof STOP_ID;
  intent: Intent;
  picture: Feature;
}

type Point = [x: number, y: number];

/** A drawing of a hand as the player sees their own in the video: palm to the camera, thumb on the left. */
function hand(out: { thumb?: boolean; fingers?: [index: boolean, middle: boolean, ring: boolean, pinky: boolean]; flat?: boolean }): Feature {
  const { thumb = false, fingers = [false, false, false, false], flat = false } = out;
  const points: Point[] = [[0, 0], [-0.35, -0.2], [-0.62, -0.5]];
  points.push(...((thumb ? [[-0.86, -0.78], [-1.05, -1.02]] : [[-0.4, -0.72], [-0.05, -0.74]]) as Point[]));
  const knuckles: Point[] = [[-0.36, -0.98], [-0.08, -1.04], [0.18, -0.98], [0.42, -0.86]];
  const lengths = [0.86, 0.96, 0.88, 0.68];
  knuckles.forEach(([x, y], f) => {
    const spread = (f - 1.4) * 0.13;
    const reach = (part: number): Point => [x + spread * part * lengths[f], y - part * lengths[f]];
    points.push([x, y], ...(fingers[f] ? [reach(0.48), reach(0.76), reach(1)] : ([[x, y - 0.26], [x, y - 0.02], [x, y + 0.2]] as Point[])));
  });
  // A flat hand held level, seen from its edge.
  const drawn = flat ? points.map(([x, y]): Point => [y, x * 0.3]) : points;
  return drawn.flatMap(([x, y]) => [-x, y, 0]); // stored as the camera sees it, which is mirrored
}

const NUMBERS: { name: string; how: string; care?: string; picture: Feature }[] = [
  { name: "One", how: "Index finger up", picture: hand({ fingers: [true, false, false, false] }) },
  { name: "Two", how: "Index and middle finger up", picture: hand({ fingers: [true, true, false, false] }) },
  { name: "Three", how: "Thumb, index and middle finger out", care: "Uses the thumb, not the ring finger, so it looks less like Four.", picture: hand({ thumb: true, fingers: [true, true, false, false] }) },
  { name: "Four", how: "Four fingers up, thumb tucked in", picture: hand({ fingers: [true, true, true, true] }) },
  { name: "Five", how: "Open hand, all five out", picture: hand({ thumb: true, fingers: [true, true, true, true] }) },
];

export const SUGGESTIONS: readonly Suggestion[] = [
  ...NUMBERS.map((n, degree): Suggestion => ({ id: `number-${degree + 1}`, group: "Numbers for chords", aliases: [`Sign ${degree + 1}`], intent: { type: "SET_CHORD", degree }, ...n })),
  {
    id: "fist", group: "Band cues", name: "Fist", builtIn: STOP_ID, intent: { type: "PAUSE" },
    how: "Raise a closed fist",
    care: "With drumsticks, your grip looks like a fist too: pick another shape for Stop.",
    picture: hand({}),
  },
  {
    id: "palm-down", group: "Band cues", name: "Palm down", intent: { type: "LOUDNESS", by: -LOUDNESS_STEP },
    how: "Flat hand, palm to the floor, held still",
    care: "Missed a lot? Tip your fingertips up a little, so the camera sees more of your hand.",
    picture: hand({ thumb: true, fingers: [true, true, true, true], flat: true }),
  },
  {
    id: "palm-up", group: "Band cues", name: "Palm up", intent: { type: "DRONE_TOGGLE" },
    how: "Flat hand, palm to the ceiling, as if carrying a plate",
    care: "Can look like Palm down to the camera. Record both, then check each one on the video.",
    picture: hand({ thumb: true, fingers: [true, true, true, true], flat: true }),
  },
  {
    id: "hand-to-head", group: "Band cues", name: "Hand to head", intent: { type: "PLAY_SECTION", name: "" },
    how: "Pat the top of your head",
    care: "This one is a move: do the whole reach each time while recording.",
    picture: hand({ thumb: true, fingers: [true, true, true, true] }),
  },
];

/** What a suggestion does here: going back goes to the section saved last. Null when there is none to go to. */
export function suggestedIntent({ intent }: Suggestion, sections: readonly Section[]): Intent | null {
  if (intent.type !== "PLAY_SECTION") return intent;
  const last = sections[sections.length - 1];
  return last ? { ...intent, name: last.name } : null;
}

/** The sign this suggestion was added as, or the built-in one it is for. */
export const existingFor = ({ builtIn, name }: Suggestion, signs: readonly Sign[]): Sign | undefined =>
  signs.find((s) => (builtIn ? s.id === builtIn : spokenKey(s.name) === spokenKey(name)));

export const suggestedSign = (s: Suggestion, sections: readonly Section[]): Sign => ({
  id: newId("s"),
  name: s.name,
  ...(s.aliases ? { aliases: s.aliases } : {}),
  intent: suggestedIntent(s, sections) ?? { type: "NONE" },
  variants: [{ id: newId("v"), samples: [] }],
});
