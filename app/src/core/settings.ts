import type { Quantize } from "./clock/clock";
import { isMeter, type Meter } from "./music/meter";
import type { Mode } from "./music/theory";
import { isInstrument, type Instrument } from "./signs/instruments";

export const CHORD_SIGNS = ["take over", "add", "swap"] as const;
export type ChordSigns = (typeof CHORD_SIGNS)[number];

export interface Settings {
  /** What the player plays: training shows each sign with it in hand. */
  instrument: Instrument;
  tonic: string;
  mode: Mode;
  sevenths: boolean;
  /** When changes land. */
  quant: Exclude<Quantize, "beat">;
  bpm: number;
  /** Time signature of the rhythm patterns and bar lines. */
  meter: Meter;
  metro: boolean;
  mute: boolean;
  /** ms a sign must be held before it counts */
  dwell: number;
  strict: number;
  /** A sign can take both hands; otherwise only the hand closest to the camera counts. */
  bothHands: boolean;
  /** palm lengths per second; faster hands are ignored */
  motion: number;
  /** name of the MIDI output port ("" = browser sound only) */
  midiOut: string;
  /** MIDI input for the DAW's clock: "auto" (a port named "Bandmate Clock"), "" (app's own clock) or a port name */
  clockIn: string;
  /** knob index (0..3) driven by height / tilt; -1 = nothing */
  heightKnob: number;
  tiltKnob: number;
  knobGain: number;
  aiModel: string;
  /** What a chord sign does while a chord loop plays. */
  chordSigns: ChordSigns;
  /** Always listen for "Kazoo, …" once started. */
  kazoo: boolean;
  /** The microphone question has been answered. */
  micAsked: boolean;
  /** Recognize speech on this computer (browsers that can) instead of in the cloud. */
  localSpeech: boolean;
}

// Same storage key as the earlier test page, so saved settings carry over.
export const SETTINGS_KEY = "bandmate.settings.v1";

export const DEFAULT_SETTINGS: Settings = {
  instrument: "drums",
  tonic: "D", mode: "major", sevenths: false, quant: "none", bpm: 90, meter: "4/4", metro: false, mute: false,
  dwell: 200, strict: 1, bothHands: false, motion: 3, midiOut: "", clockIn: "auto", heightKnob: 0, tiltKnob: 1, knobGain: 1,
  aiModel: "anthropic/claude-haiku-5.5",
  chordSigns: "take over",
  kazoo: true, micAsked: false, localSpeech: false,
};

const clamp = (v: unknown, lo: number, hi: number, d: number) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : d;
};

/** Fill gaps and pull every value into range (saved data may be old or hand-edited). */
export function sanitizeSettings(raw: Partial<Settings> | null | undefined): Settings {
  const s = { ...DEFAULT_SETTINGS, ...(raw ?? {}) };
  return {
    ...s,
    instrument: isInstrument(s.instrument) ? s.instrument : "drums",
    mode: s.mode === "minor" ? "minor" : "major",
    quant: s.quant === "bar" || (s.quant as Quantize) === "beat" ? "bar" : "none", // "next beat" was a choice once
    chordSigns: CHORD_SIGNS.includes(s.chordSigns) ? s.chordSigns : "take over",
    bpm: clamp(s.bpm, 40, 220, 90),
    meter: isMeter(s.meter) ? s.meter : "4/4",
    dwell: clamp(s.dwell, 0, 1500, 200),
    strict: clamp(s.strict, 0.6, 2, 1),
    bothHands: s.bothHands === true,
    motion: clamp(s.motion, 0.5, 20, 3),
    heightKnob: Math.round(clamp(s.heightKnob, -1, 3, 0)),
    tiltKnob: Math.round(clamp(s.tiltKnob, -1, 3, 1)),
    knobGain: clamp(s.knobGain, 0.5, 2, 1),
  };
}
