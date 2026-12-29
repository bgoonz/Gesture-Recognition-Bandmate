// The health light, the hidden performance numbers and the recognition test. Apart from the main
// store because they change every second; bandmate/diagnostics.ts is the only writer.
import { create } from "zustand";
import type { Health } from "../core/health/health";
import type { Second } from "../core/health/report";
import type { Report } from "../core/replay/replay";

export interface HealthState {
  health: Health;
  /** The performance numbers are on screen (key H). */
  numbersOpen: boolean;
  /** The latest second, only kept fresh while the numbers are open. */
  numbers: (Second & { setup: Record<string, unknown> }) | null;
  /** The last recording of hands, and how the signs did on it (null while working that out). */
  test: { recordedAt: string; report: Report | null } | null;
}

export const useHealthStore = create<HealthState>()(() => ({ health: { level: "off", why: "" }, numbersOpen: false, numbers: null, test: null }));
