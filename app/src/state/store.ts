// What the UI shows. The Bandmate controller (src/bandmate) is the only writer; components
// read with selectors and call controller methods to act. Per-frame values live in live.ts.
import type { KazooLogEntry } from "../core/ai/kazooLog";
import { NO_LESSONS, type Lessons } from "../core/ai/learned";
import { create } from "zustand";
import type { Problem } from "../core/health/problems";
import type { FollowState } from "../core/drummer/tempoFollower";
import type { HitLibrary, HitSound } from "../core/drummer/triggers";
import type { LogicPort } from "../core/midi/soundSource";
import type { Meter } from "../core/music/meter";
import { partLights, type PartLight } from "../core/music/partLights";
import type { Facts, Line } from "../core/soundcheck/soundcheck";
import type { SwitchRole } from "../core/midi/switches";
import type { OfflineState } from "../services/offline";
import type { Section } from "../core/music/playing";
import type { Part } from "../core/rhythm/part";
import type { RecordingStep } from "../core/signs/recording";
import type { Verdict } from "../core/signs/shapeCheck";
import type { ShowStage } from "../core/signs/showBack";
import type { SignFix } from "../core/signs/tuning";
import { DEFAULT_SETTINGS, type Hearing, type Settings } from "../core/settings";
import { createLibrary, type Library } from "../core/vocab/vocabulary";
import type { Mic } from "../services/microphone";
import type { PortInfo } from "../services/midi";
import { installed } from "../services/platform";

export type Mode = "train" | "play";

export interface LogEntry {
  id: number;
  t: string;
  kind: "midi" | "intent" | "info" | "ai";
  text: string;
  hex?: string;
  role?: string;
}

/** Kazoo's ears: off, waiting for its name, or heard its name and waiting for the command. */
export type VoiceState = "off" | "listening" | "awake" | "thinking" | "error";

/** "Now show it to me", after a recording. */
export interface SignCheck {
  signId: string;
  variantId: string;
  stage: ShowStage;
  verdict: Verdict;
}

/** The first run, one thing at a time: teach a shape, show it again, teach what playing looks like. */
export type FirstRunStep = "welcome" | "shape" | "again" | "playing" | "ready";

export interface Hud {
  sign: string;
  candidate: string | null;
  fired: string | null;
}

/** What is sounding and what comes next. */
export interface Now {
  chord: string;
  /** Everything that is sounding, and everything that is waiting, in words. */
  sub: string;
  next: string;
  /** The next chord (or bar change) alone: the parts show their own waiting. */
  upNext: string;
  /** The time signature being played: the one in Settings may still be waiting for the bar. */
  meter: Meter;
  lights: PartLight[];
}

/** Something removed in Train, or signs restored: said on screen, with Undo when it can be taken back. */
export interface Removal {
  id: number;
  text: string;
  undo: boolean;
}

/** An earlier version of the signs that can be restored. */
export interface SavedVersion {
  id: string;
  at: number;
  summary: string;
}

/** Listening to the drummer: hits that do things, and following the tempo. */
export interface DrummerState {
  listening: "off" | "starting" | "checking" | "on" | "error";
  /** What the sound check or teaching found, or why it can't listen. */
  message: string;
  library: HitLibrary;
  /** What is being taught: a hit's sound or pad, or what normal playing sounds like. */
  teaching: { what: "sound" | "pad" | "playing"; id: string; sounds: HitSound[] } | null;
  /** The hit that went off last, and how many have. */
  heard: { id: string; count: number } | null;
  /** Null while the tempo isn't following the drummer. */
  follow: FollowState | null;
}

/** Who is signed in, and how saving to their account is going. */
export interface AccountView {
  name: string | null;
  note: string;
  error: boolean;
}

export interface AppState {
  settings: Settings;
  mode: Mode;
  library: Library;
  activeId: string;
  selectedSignId: string | null;
  /** The modifier to bring into view: just added, or to be removed by hand. */
  shownModifier: { id: string } | null;
  phase: "idle" | "starting" | "running";
  status: { text: string; error: boolean };
  problems: readonly Problem[];
  /** The window is hidden or covered (by the DAW): hand signs pause, the music carries on. */
  hidden: boolean;
  /** What Kazoo said, or a sign that needs more than a few words. */
  caption: { id: number; you: string; text: string } | null;
  hud: Hud;
  /** Increments on every fired sign, to flash the check mark. */
  fireCount: number;
  /** What the last sign, key or button did ("Congas in"), for a moment. Its id is higher than an older caption's. */
  outcome: { id: number; text: string; detail: string } | null;
  now: Now;
  knobLive: boolean;
  recording: RecordingStep | null;
  signCheck: SignCheck | null;
  /** null: the whole app shows. */
  firstRun: FirstRunStep | null;
  midi: { supported: boolean; ready: boolean; connected: boolean; outputs: PortInfo[]; inputs: PortInfo[]; following: boolean; clockLost: boolean; clockName: string; bpm: number };
  log: LogEntry[];
  showIntents: boolean;
  voice: VoiceState;
  /** Words Kazoo is hearing right now, or why it can't hear. */
  voiceText: string;
  /** Kazoo's debug log, newest first. */
  kazooLog: KazooLogEntry[];
  /** Kazoo can ask the AI: with a key saved here, or through an account. */
  hasAiKey: boolean;
  /** The microphones to choose from; empty until the browser may use one. */
  mics: Mic[];
  /** A way of hearing that is being downloaded. */
  hearingToCome: Hearing | null;
  /** Null when the app was built without a server. */
  account: AccountView | null;
  /** Parts Kazoo wrote that were kept. */
  keptParts: Part[];
  /** Sections of the song that were saved. */
  sections: Section[];
  /** What was removed by hand since the app opened, oldest first. */
  removals: Removal[];
  /** Newest first. */
  signVersions: SavedVersion[];
  /** Signs recorded since they were last saved to a file. */
  notInFile: string[];
  drummer: DrummerState;
  /** Wordings Kazoo learned from the AI, and the ones it offers to learn. */
  lessons: Lessons;
  settingsOpen: boolean;
  /** Play shows the workshop too: sign table, buttons, song controls and logs. */
  detailsOpen: boolean;
  /** The Soundcheck screen; null while it is closed. */
  soundcheck: { lines: Line[]; signs: Facts["signs"] } | null;
  /** The foot switch or pad that takes the next press. */
  learningSwitch: SwitchRole | null;
  /** Whether the app opens without internet, and whether a newer version waits. */
  offline: OfflineState;
  /** What the last "Fix a problem" button did. */
  signFix: SignFix | null;
  /** Why "Sound comes from: Logic" couldn't be set yet: several ports, none, or no MIDI at all. */
  soundProblem: Exclude<LogicPort, { kind: "found" }> | { kind: "blocked" } | null;
}

/** Shown in place of a chord when none is held. */
export const NO_CHORD = "—";

const lib = createLibrary();

export const useAppStore = create<AppState>()(() => ({
  settings: DEFAULT_SETTINGS,
  mode: "train",
  library: lib,
  activeId: lib.mainId,
  selectedSignId: null,
  shownModifier: null,
  phase: "idle",
  status: { text: `${installed ? "" : "Needs Chrome or Edge. "}The camera image never leaves this computer. Talking to Kazoo is optional, and asks first.`, error: false },
  problems: [],
  hidden: false,
  caption: null,
  hud: { sign: "no hand", candidate: null, fired: null },
  fireCount: 0,
  outcome: null,
  now: { chord: NO_CHORD, sub: "silent", next: "", upNext: "", meter: DEFAULT_SETTINGS.meter, lights: partLights({ drone: "off", loop: "off", layers: [] }) },
  knobLive: false,
  recording: null,
  signCheck: null,
  firstRun: null,
  midi: { supported: true, ready: false, connected: false, outputs: [], inputs: [], following: false, clockLost: false, clockName: "", bpm: 90 },
  log: [],
  showIntents: true,
  voice: "off",
  voiceText: "",
  kazooLog: [],
  hasAiKey: false,
  mics: [],
  hearingToCome: null,
  account: null,
  keptParts: [],
  sections: [],
  removals: [],
  signVersions: [],
  notInFile: [],
  drummer: { listening: "off", message: "", library: { triggers: [], playing: [] }, teaching: null, heard: null, follow: null },
  lessons: NO_LESSONS,
  settingsOpen: false,
  detailsOpen: false,
  soundcheck: null,
  learningSwitch: null,
  offline: { state: "off", update: false, canInstall: false },
  signFix: null,
  soundProblem: null,
}));

/** The vocabulary in use. */
export const useActiveVocabulary = () =>
  useAppStore((s) => s.library.vocabularies.find((v) => v.id === s.activeId) ?? s.library.vocabularies[0]);
