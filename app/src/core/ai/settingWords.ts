// The settings Kazoo can change, in the names and numbers shown on screen: what the AI is told,
// how a value it sends is read, and how a change is announced.
import { KNOBS } from "../intents/intents";
import { CHORD_SIGNS, type ChordSigns, type Settings } from "../settings";
import { INSTRUMENT_WORDS, INSTRUMENTS, isInstrument } from "../signs/instruments";
import { SENSITIVITY, toSensitivity, toStrict } from "../signs/tuning";

const KNOB_CHOICES = `${KNOBS.join(", ")} or nothing`;

/** Told to the AI. The quoted names are the ones on screen. */
export const SETTING_NAMES = {
  instrument: `"I play": what the player plays, so training asks for each sign with it in hand: ${INSTRUMENTS.join(", ")} (default drums)`,
  sign_sensitivity: `"Signs fire": how easily signs fire, in %, from ${SENSITIVITY.min} (strict: fewer accidental signs) to ${SENSITIVITY.max} (relaxed: fewer missed signs); default 100`,
  both_hands: '"Use both hands for signs", true/false (default false: only the hand closest to the camera counts)',
  hold_ms: '"Hold before a sign counts", 0 to 1500 ms (default 200)',
  motion_limit: '"Ignore hands moving faster than", 0.5 to 20 palms per second (default 3)',
  height_knob: `"Raising my hand controls" (while holding a chord sign): ${KNOB_CHOICES}`,
  tilt_knob: `"Tilting my hand controls" (while holding a chord sign): ${KNOB_CHOICES}`,
  knob_sensitivity: '"Knob sensitivity": how far the knobs move per hand movement, 0.5 to 2 (default 1)',
  chord_changes_land: "When changes land: 'right away' or 'next bar'. There is no 'next beat'",
  seventh_chords: '"7th chords", true/false',
  metronome: '"Metronome", true/false',
  chord_signs_during_loop: "\"A chord sign during a loop\": 'take over' (ends the loop, default), 'add' (joins the end of the loop) or 'swap' (replaces the chord playing now)",
  mute_browser_sound: '"Mute browser sound", true/false (for when the DAW makes the sound)',
} as const;
export type SettingName = keyof typeof SETTING_NAMES;

const number = (v: unknown) => {
  const text = String(v).replace(/\s*(?:%|percent|ms|milliseconds)\s*$/i, "").trim();
  const n = Number(text);
  if (!text || !Number.isFinite(n)) throw new Error(`"${v}" is not a number`);
  return n;
};
export const isOn = (v: unknown) => v === true || v === "true" || v === "on" || v === "yes";

export function knobIndex(v: unknown): number {
  if (/nothing|none|off/i.test(String(v))) return -1;
  const i = KNOBS.findIndex((k) => k.toLowerCase() === String(v).toLowerCase());
  if (i < 0) throw new Error(`unknown knob ${v}`);
  return i;
}

const PATCH: Record<SettingName, (v: unknown) => Partial<Settings> | string> = {
  instrument: (v) => {
    const i = String(v).trim().toLowerCase();
    return isInstrument(i) ? { instrument: i } : `I know ${INSTRUMENTS.join(", ")}. Which one?`;
  },
  sign_sensitivity: (v) => ({ strict: toStrict(number(v)) }),
  both_hands: (v) => ({ bothHands: isOn(v) }),
  hold_ms: (v) => ({ dwell: number(v) }),
  motion_limit: (v) => ({ motion: number(v) }),
  height_knob: (v) => ({ heightKnob: knobIndex(v) }),
  tilt_knob: (v) => ({ tiltKnob: knobIndex(v) }),
  knob_sensitivity: (v) => ({ knobGain: number(v) }),
  chord_changes_land: (v) => {
    if (/\bbar\b/i.test(String(v))) return { quant: "bar" };
    if (/right away|immediate|instant|\bnow\b/i.test(String(v))) return { quant: "none" };
    return "Changes can land right away or on the next bar. Which one?";
  },
  seventh_chords: (v) => ({ sevenths: isOn(v) }),
  metronome: (v) => ({ metro: isOn(v) }),
  chord_signs_during_loop: (v) =>
    CHORD_SIGNS.includes(v as ChordSigns) ? { chordSigns: v as ChordSigns } : "During a loop, a chord sign can take over, add or swap. Which one?",
  mute_browser_sound: (v) => ({ mute: isOn(v) }),
};

/** The change a value asks for, or a sentence saying what is possible instead. Throws on nonsense. */
export function settingPatch(name: string, value: unknown): Partial<Settings> | string {
  if (!Object.hasOwn(PATCH, name)) throw new Error(`no setting ${name}`);
  return PATCH[name as SettingName](value);
}

/** Every setting Kazoo can change, as shown on screen. */
export function settingValues(s: Settings): Record<SettingName, string | number | boolean> {
  return {
    instrument: s.instrument,
    sign_sensitivity: toSensitivity(s.strict), both_hands: s.bothHands, hold_ms: s.dwell, motion_limit: s.motion,
    height_knob: KNOBS[s.heightKnob] ?? "nothing", tilt_knob: KNOBS[s.tiltKnob] ?? "nothing",
    knob_sensitivity: s.knobGain, chord_changes_land: s.quant === "bar" ? "next bar" : "right away",
    seventh_chords: s.sevenths, metronome: s.metro, chord_signs_during_loop: s.chordSigns, mute_browser_sound: s.mute,
  };
}

const LOOP_WORDS: Record<ChordSigns, string> = { "take over": "takes over", add: "joins the end of the loop", swap: "replaces the chord playing now" };

/** "Metronome on", "Signs fire: 100% → 85%". */
export function describeChange(name: SettingName, before: Settings, after: Settings): string {
  const now = settingValues(after)[name];
  const numbers = (label: string, unit = "") => {
    const was = settingValues(before)[name];
    return was === now ? `${label}: still ${now}${unit}` : `${label}: ${was}${unit} → ${now}${unit}`;
  };
  switch (name) {
    case "instrument": return `I play: ${INSTRUMENT_WORDS[after.instrument].label}`;
    case "sign_sensitivity": return numbers("Signs fire", "%");
    case "both_hands": return now ? "Signs can use both hands" : "Signs use one hand, the closest to the camera";
    case "hold_ms": return numbers("Hold before a sign counts", " ms");
    case "motion_limit": return numbers("Ignore hands moving faster than", " palms/s");
    case "knob_sensitivity": return numbers("Knob sensitivity");
    case "height_knob": return `Raising my hand controls ${now}`;
    case "tilt_knob": return `Tilting my hand controls ${now}`;
    case "chord_changes_land": return after.quant === "bar" ? "Changes land on the next bar" : "Changes land right away";
    case "seventh_chords": return `7th chords ${now ? "on" : "off"}`;
    case "metronome": return `Metronome ${now ? "on" : "off"}`;
    case "chord_signs_during_loop": return `A chord sign during a loop ${LOOP_WORDS[after.chordSigns]}`;
    case "mute_browser_sound": return `Mute browser sound ${now ? "on" : "off"}`;
  }
}
