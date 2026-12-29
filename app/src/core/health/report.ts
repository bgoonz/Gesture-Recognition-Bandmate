// The file behind "Save diagnostics": what someone needs to work out later why a rehearsal went
// wrong. Numbers and text only: no picture, no sound, and not the AI key.
import type { RehearsalEntry } from "../log/rehearsal";
import type { Settings } from "../settings";
import type { Level } from "./health";
import type { Stats } from "./monitor";

/** One second of the session. */
export interface Second extends Stats {
  /** Date.now() */
  at: number;
  level: Level;
  why: string;
  stuckNotes: number;
  clockJitterMs: number | null;
  memoryMB: number | null;
}

export interface DiagnosticsFile {
  kind: "bandmate-diagnostics";
  version: 1;
  savedAt: string;
  browser: string;
  setup: Record<string, unknown>;
  settings: Settings;
  /** Oldest first. */
  seconds: Second[];
  midi: string[];
  rehearsal: RehearsalEntry[];
}

const tidy = (_: string, v: unknown) => (typeof v === "number" && !Number.isInteger(v) ? Math.round(v * 100) / 100 : v);
/** Keys typed or pasted in the wrong box end up in the log of what Kazoo was asked. */
const KEYS = /sk-[\w-]{8,}/g;

export const diagnosticsText = (file: DiagnosticsFile) => JSON.stringify(file, tidy, 1).replace(KEYS, "[key removed]");
