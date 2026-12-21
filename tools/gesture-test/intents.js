// The things a sign can do. Data, so the Train menu, the cheat sheet and the AI tools
// are all built from the same list.

const ROMAN = ["I", "II", "III", "IV", "V", "VI", "VII"];

export const INTENT_CHOICES = [
  ...ROMAN.map((r, i) => ({ label: `Chord ${r}`, intent: { type: "SET_CHORD", degree: i } })),
  { label: "Chord off", intent: { type: "CHORD_OFF" } },
  { label: "Drone on/off", intent: { type: "DRONE_TOGGLE" } },
  { label: "Stop all (panic)", intent: { type: "STOP_ALL" } },
  { label: "Rhythm on/off: Shaker", intent: { type: "RHYTHM_TOGGLE", pattern: "shaker" } },
  { label: "Rhythm on/off: Congas", intent: { type: "RHYTHM_TOGGLE", pattern: "congas" } },
  { label: "Rhythm on/off: Bass groove", intent: { type: "RHYTHM_TOGGLE", pattern: "bassGroove" } },
  { label: "Rhythm on/off: Arpeggio", intent: { type: "RHYTHM_TOGGLE", pattern: "arp" } },
  { label: "Stop all rhythms", intent: { type: "RHYTHM_STOP" } },
  ...[1, 2, 3, 4, 5, 6, 7, 8].map((n) => ({ label: `Song section / scene ${n} (DAW)`, intent: { type: "SET_SCENE", scene: n } })),
];

/** The four macro knobs (CC 20 to 23 on the control channel). Height and tilt can each drive one. */
export const KNOBS = ["Intensity", "Brightness", "Space", "Movement"];

export const sameIntent = (a, b) => JSON.stringify(a) === JSON.stringify(b);
export const intentIndex = (intent) => INTENT_CHOICES.findIndex((c) => sameIntent(c.intent, intent));

/** Chord signs also steer the knobs with height and tilt while held (B2, B7). */
export const isContinuous = (intent) => intent?.type === "SET_CHORD";

export { ROMAN };
