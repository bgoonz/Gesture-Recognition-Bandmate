// Time signatures. Positions everywhere are in quarter-note beats (the DAW's MIDI clock is
// 24 per quarter), so a bar of 6/8 is 3 beats long, like 3/4, but the patterns group its
// six eighths as 3 + 3. A bar of 5/8 is 2.5 beats, grouped 3 + 2,
// and a bar of 7/8 is 3.5, grouped 2 + 2 + 3.
export const METERS = ["4/4", "3/4", "6/8", "5/8", "7/8", "5/4", "12/8"] as const;
export type Meter = (typeof METERS)[number];

export const METER_BEATS: Record<Meter, number> = { "4/4": 4, "3/4": 3, "6/8": 3, "5/8": 2.5, "7/8": 3.5, "5/4": 5, "12/8": 6 };

/** Where the beats you would tap fall in a bar: dotted quarters in 6/8, long then short in 5/8. */
export const PULSES: Record<Meter, readonly number[]> = { "4/4": [0, 1, 2, 3], "3/4": [0, 1, 2], "6/8": [0, 1.5], "5/8": [0, 1.5], "7/8": [0, 1, 2], "5/4": [0, 1, 2, 3, 4], "12/8": [0, 1.5, 3, 4.5] };

export const isMeter = (v: unknown): v is Meter => (METERS as readonly unknown[]).includes(v);

/**
 * Where the bar lines are. Bars are counted from `origin` (the beat where the current meter
 * began), so the meter can change mid-song on a bar line without shifting later bars.
 * A new clock epoch (start, stop, switching to the DAW's clock) puts the origin back to 0.
 */
export class BarGrid {
  beatsPerBar: number;
  private pulses: readonly number[];
  private origin = 0;
  private epoch = -1;

  constructor(meter: Meter = "4/4") {
    this.beatsPerBar = METER_BEATS[meter];
    this.pulses = PULSES[meter];
  }

  private sync(epoch: number) {
    if (epoch !== this.epoch) {
      this.epoch = epoch;
      this.origin = 0;
    }
  }

  /** The first bar line strictly after `pos` (beats). */
  nextBar(pos: number, epoch: number) {
    this.sync(epoch);
    const bar = this.beatsPerBar;
    return this.origin + Math.ceil((pos - this.origin + 0.02) / bar) * bar;
  }

  private barOf(pos: number) {
    return this.origin + Math.floor((pos - this.origin) / this.beatsPerBar) * this.beatsPerBar;
  }

  /** The first tapped beat strictly after `pos`. */
  nextPulse(pos: number, epoch: number) {
    this.sync(epoch);
    const bar = this.barOf(pos);
    return bar + (this.pulses.find((p) => bar + p >= pos + 0.02) ?? this.beatsPerBar);
  }

  /** The tapped beat that `pos` is in: its number in the bar (0 = the downbeat) and where it began. */
  pulseAt(pos: number, epoch: number) {
    this.sync(epoch);
    const bar = this.barOf(pos);
    const index = this.pulses.findLastIndex((p) => bar + p <= pos);
    return { index, at: bar + this.pulses[index] };
  }

  /** Switch meter with a bar line at `at` (beats). */
  set(meter: Meter, at: number, epoch: number) {
    this.sync(epoch);
    this.beatsPerBar = METER_BEATS[meter];
    this.pulses = PULSES[meter];
    this.origin = at;
  }
}

/** In these, a beat is a quarter note, and its two halves can swing. */
export const canSwing = (meter: Meter) => meter.endsWith("/4");

/**
 * How much later than written a moment is played, both in 16ths (`at` counts from a bar line).
 * Everything inside the beat stretches with it, so 16ths swing too. At 100% the second half of a
 * beat falls on the last note of a triplet.
 */
export function swingDelay(at: number, percent: number, meter: Meter): number {
  if (!percent || !canSwing(meter)) return 0;
  const inBeat = at % 4;
  return (percent / 100) * (Math.min(inBeat, 4 - inBeat) / 2) * (2 / 3);
}
