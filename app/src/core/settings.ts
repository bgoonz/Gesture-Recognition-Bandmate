import type { Quantize } from "./clock/clock";
import type { Switches } from "./midi/switches";
import type { Meter } from "./music/meter";
import type { Mode } from "./music/theory";
import type { Instrument } from "./signs/instruments";

export const CHORD_SIGNS = ["take over", "add", "swap"] as const;
export type ChordSigns = (typeof CHORD_SIGNS)[number];

/** What guides a recording, besides the words on the video. */
export const RECORDING_PROMPTS = ["voice", "beeps", "off"] as const;
export type RecordingPrompts = (typeof RECORDING_PROMPTS)[number];
/** Who turns speech into words: the browser online, the browser on this computer, or Kazoo itself on this computer. */
export const HEARING = ["browser", "browser here", "own"] as const;
export type Hearing = (typeof HEARING)[number];

export interface Settings {
  /** What the player plays: training shows each sign with it in hand. */
  instrument: Instrument;
  recordingPrompts: RecordingPrompts;
  tonic: string;
  mode: Mode;
  sevenths: boolean;
  /** When changes land. */
  quant: Exclude<Quantize, "beat">;
  bpm: number;
  /** Time signature of the rhythm patterns and bar lines. */
  meter: Meter;
  /** How much the beats swing: 0 straight, 100 triplets. */
  swing: number;
  metro: boolean;
  mute: boolean;
  /** This computer plays drums, bass and riffs from recordings of real instruments instead of the synth. */
  recorded: boolean;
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
  /** ms that timed music is sent later (or, below 0, earlier), to line it up with what is heard */
  nudge: number;
  /** Foot switches and pads for stopping everything and for talking to Kazoo. */
  switches: Switches;
  /** what height / tilt drive, as an index into HAND_KNOBS; -1 = nothing */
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
  hearing: Hearing;
  /** The microphone Kazoo listens to, by the browser's id for it ("" = the computer's usual one). */
  mic: string;
  /** Taught hits and MIDI pads do what they were set to. */
  hitTriggers: boolean;
  /** The app's own tempo follows the drummer. */
  followTempo: boolean;
  /** How soft a hit may be and still count, in %. */
  hitSensitivity: number;
  /** Signs count only above a line. */
  signZone: boolean;
  /** Where that line is, in % of the picture from the bottom. */
  zoneLine: number;
}

// Same storage key as the earlier test page, so saved settings carry over.
export const SETTINGS_KEY = "bandmate.settings.v1";

export const DEFAULT_SETTINGS: Settings = {
  instrument: "drums", recordingPrompts: "voice",
  tonic: "D", mode: "major", sevenths: false, quant: "none", bpm: 90, meter: "4/4", swing: 0, metro: false, mute: false, recorded: true,
  dwell: 200, strict: 1, bothHands: false, motion: 3, midiOut: "", clockIn: "auto", nudge: 0, switches: { panic: null, talk: null }, heightKnob: 0, tiltKnob: 1, knobGain: 1,
  aiModel: "anthropic/claude-haiku-5.5",
  chordSigns: "take over",
  kazoo: true, micAsked: false, hearing: "browser", mic: "",
  hitTriggers: false, followTempo: false, hitSensitivity: 50, signZone: false, zoneLine: 50,
};
