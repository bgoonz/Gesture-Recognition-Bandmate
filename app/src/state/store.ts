// What the UI shows. The Bandmate controller (src/bandmate) is the only writer; components
// read with selectors and call controller methods to act. Per-frame values live in live.ts.
import type { KazooLogEntry } from "../core/ai/kazooLog";
import { create } from "zustand";
import type { LogicPort } from "../core/midi/soundSource";
import type { Facts, Line } from "../core/soundcheck/soundcheck";
import type { SwitchRole } from "../core/midi/switches";
import type { OfflineState } from "../services/offline";
import type { Section } from "../core/music/playing";
import type { Part } from "../core/rhythm/part";
import type { RecordingStep } from "../core/signs/recording";
import type { SignFix } from "../core/signs/tuning";
import { DEFAULT_SETTINGS, type Settings } from "../core/settings";
import { createLibrary, type Library } from "../core/vocab/vocabulary";
import type { PortInfo } from "../services/midi";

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

export interface Hud {
  sign: string;
  candidate: string | null;
  fired: string | null;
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
  alert: { text: string; sub: string } | null;
  /** The window is hidden or covered (by the DAW): hand signs pause, the music carries on. */
  hidden: boolean;
  caption: { you: string; text: string } | null;
  hud: Hud;
  /** Increments on every fired sign, to flash the check mark. */
  fireCount: number;
  now: { chord: string; sub: string; next: string };
  knobLive: boolean;
  recording: RecordingStep | null;
  midi: { supported: boolean; ready: boolean; connected: boolean; outputs: PortInfo[]; inputs: PortInfo[]; following: boolean; clockLost: boolean; clockName: string; bpm: number };
  log: LogEntry[];
  showIntents: boolean;
  voice: VoiceState;
  /** Words Kazoo is hearing right now, or why it can't hear. */
  voiceText: string;
  /** Kazoo's debug log, newest first. */
  kazooLog: KazooLogEntry[];
  hasAiKey: boolean;
  /** Parts Kazoo wrote that were kept. */
  keptParts: Part[];
  /** Sections of the song that were saved. */
  sections: Section[];
  settingsOpen: boolean;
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

const lib = createLibrary();

export const useAppStore = create<AppState>()(() => ({
  settings: DEFAULT_SETTINGS,
  mode: "train",
  library: lib,
  activeId: lib.mainId,
  selectedSignId: null,
  shownModifier: null,
  phase: "idle",
  status: { text: "Needs Chrome or Edge. The camera image never leaves this computer. Talking to Kazoo is optional, and asks first.", error: false },
  alert: null,
  hidden: false,
  caption: null,
  hud: { sign: "no hand", candidate: null, fired: null },
  fireCount: 0,
  now: { chord: "—", sub: "silent", next: "" },
  knobLive: false,
  recording: null,
  midi: { supported: true, ready: false, connected: false, outputs: [], inputs: [], following: false, clockLost: false, clockName: "", bpm: 90 },
  log: [],
  showIntents: true,
  voice: "off",
  voiceText: "",
  kazooLog: [],
  hasAiKey: false,
  keptParts: [],
  sections: [],
  settingsOpen: false,
  soundcheck: null,
  learningSwitch: null,
  offline: { state: "off", update: false, canInstall: false },
  signFix: null,
  soundProblem: null,
}));

/** The vocabulary in use. */
export const useActiveVocabulary = () =>
  useAppStore((s) => s.library.vocabularies.find((v) => v.id === s.activeId) ?? s.library.vocabularies[0]);
