// What the UI shows. The Bandmate controller (src/bandmate) is the only writer; components
// read with selectors and call controller methods to act.
import { create } from "zustand";
import type { RecordingView } from "../core/signs/recording";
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

export interface ChatEntry {
  id: number;
  kind: "user" | "assistant" | "tool";
  text: string;
}

export interface Hud {
  sign: string;
  detail: string;
  progress: number;
  full: boolean;
  candidate: string | null;
  fired: string | null;
}

export interface AppState {
  settings: Settings;
  mode: Mode;
  library: Library;
  activeId: string;
  selectedSignId: string | null;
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
  knobs: number[];
  knobLive: boolean;
  beat: number;
  recording: RecordingView | null;
  midi: { supported: boolean; outputs: PortInfo[]; inputs: PortInfo[]; following: boolean; clockName: string; bpm: number };
  log: LogEntry[];
  showIntents: boolean;
  chat: ChatEntry[];
  listening: boolean;
  hasAiKey: boolean;
  settingsOpen: boolean;
}

const lib = createLibrary();

export const useAppStore = create<AppState>()(() => ({
  settings: DEFAULT_SETTINGS,
  mode: "train",
  library: lib,
  activeId: lib.mainId,
  selectedSignId: null,
  phase: "idle",
  status: { text: "Needs Chrome or Edge. Everything runs on this computer; the camera image never leaves the page.", error: false },
  alert: null,
  hidden: false,
  caption: null,
  hud: { sign: "no hand", detail: "", progress: 0, full: false, candidate: null, fired: null },
  fireCount: 0,
  now: { chord: "—", sub: "silent", next: "" },
  knobs: [64, 64, 50, 40],
  knobLive: false,
  beat: -1,
  recording: null,
  midi: { supported: true, outputs: [], inputs: [], following: false, clockName: "", bpm: 90 },
  log: [],
  showIntents: true,
  chat: [],
  listening: false,
  hasAiKey: false,
  settingsOpen: false,
}));

/** The vocabulary in use. */
export const useActiveVocabulary = () =>
  useAppStore((s) => s.library.vocabularies.find((v) => v.id === s.activeId) ?? s.library.vocabularies[0]);
