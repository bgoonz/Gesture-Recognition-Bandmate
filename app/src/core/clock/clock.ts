// Clocks give beat positions. Two sources share one interface: the app's own clock
// (InternalClock) and the DAW's MIDI clock (MidiClock: Logic Pro is the tempo master and sends
// clock on the "Bandmate Clock" IAC bus). ClockRouter follows the DAW whenever its transport is
// running and its clock is arriving, and falls back to the app's own clock otherwise.
// The Scheduler (core/scheduler) turns beat positions into timed MIDI.

export type Quantize = "none" | "beat" | "bar";

export interface Clock {
  readonly running: boolean;
  readonly beatsPerBar: number;
  /** Beats per minute (measured, for the MIDI clock). */
  readonly bpm: number;
  /** Changes whenever beat positions stop being comparable with earlier ones (start, stop, jump, switching source). */
  readonly epoch: number;
  /** Fractional beats since the clock started. */
  position(now?: number): number;
  /** The performance.now() time at which beat position `pos` happens (extrapolated). */
  timeAt(pos: number): number;
}

export const now = () => performance.now();
