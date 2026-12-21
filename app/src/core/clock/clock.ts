// Clocks time quantized changes and rhythm patterns. Two sources share one interface:
// the app's own clock (InternalClock) and the DAW's MIDI clock (MidiClock: Logic Pro is the
// tempo master and sends clock on the "Bandmate Clock" IAC bus). ClockRouter follows the DAW
// whenever its transport is running and falls back to the app's own clock otherwise.

export type Quantize = "none" | "beat" | "bar";

export interface Clock {
  readonly running: boolean;
  readonly beatsPerBar: number;
  /** Beats per minute (measured, for the MIDI clock). */
  readonly bpm: number;
  /** Fractional beats since the clock started. */
  position(now?: number): number;
  /** The performance.now() time at which beat position `pos` happens (extrapolated). */
  timeAt(pos: number): number;
  /** Run fn at the next beat or bar boundary; right away if not running or quantize is "none". */
  schedule(fn: () => void, quantize: Quantize): void;
  /** Drop everything scheduled (panic). */
  clearPending(): void;
}

export const now = () => performance.now();
