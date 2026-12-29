// Values that change on every camera frame or beat. They never go into React state: components
// read them with a transient subscription (components/useLive.ts) and write straight to the DOM.
// Like the main store, only the Bandmate controller writes here.
import { create } from "zustand";

export interface LiveState {
  /** Dwell progress of the sign being held, 0..1. */
  progress: number;
  /** The sign is held long enough to fire. */
  full: boolean;
  /** The line under the sign name (what it plays, or the closest match while training). */
  detail: string;
  /** What the hand can steer (HAND_KNOBS), 0..127. */
  knobs: number[];
  /** How loud the microphone is while listening for hits, in dB. */
  hitLevel: number;
  /** Beat in the bar, -1 before the clock runs. */
  beat: number;
  /** Bar of the loop that was made from the playing, -1 when there is none. */
  loopBar: number;
  /** Progress of the current recording phase, 0..1, and its status line. */
  recordingProgress: number;
  recordingCount: string;
  /** Seconds until the recording starts, 0 for none. */
  recordingCountdown: number;
}

export const useLiveStore = create<LiveState>()(() => ({
  progress: 0,
  full: false,
  detail: "",
  knobs: [64, 64, 50, 40, 0],
  hitLevel: -100,
  beat: -1,
  loopBar: -1,
  recordingProgress: 0,
  recordingCount: "",
  recordingCountdown: 0,
}));
