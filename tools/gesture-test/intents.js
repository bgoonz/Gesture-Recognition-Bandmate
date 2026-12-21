// The things a sign can do. Data, so the Train menu, the cheat sheet and the AI tools
// are all built from the same list.

const ROMAN = ["I", "II", "III", "IV", "V", "VI", "VII"];

export const INTENT_CHOICES = [
  ...ROMAN.map((r, i) => ({ label: `Chord ${r}`, intent: { type: "SET_CHORD", degree: i } })),
  { label: "Chord off", intent: { type: "CHORD_OFF" } },
  { label: "Drone on/off", intent: { type: "DRONE_TOGGLE" } },
  { label: "Stop all (panic)", intent: { type: "STOP_ALL" } },
  ...[1, 2, 3, 4, 5, 6, 7, 8].map((n) => ({ label: `Ableton scene ${n}`, intent: { type: "SET_SCENE", scene: n } })),
];

export const sameIntent = (a, b) => JSON.stringify(a) === JSON.stringify(b);
export const intentIndex = (intent) => INTENT_CHOICES.findIndex((c) => sameIntent(c.intent, intent));

/** Chord signs get height/tilt control; others don't need those training phases. */
export const isContinuous = (intent) => intent?.type === "SET_CHORD" || intent?.type === "DRONE_TOGGLE";

export { ROMAN };
