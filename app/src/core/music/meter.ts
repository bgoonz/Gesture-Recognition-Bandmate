// Time signatures. Positions everywhere are in quarter-note beats (the DAW's MIDI clock is
// 24 per quarter), so a bar of 6/8 is 3 beats long, like 3/4, but the patterns group its
// six eighths as 3 + 3.
export const METERS = ["4/4", "3/4", "6/8"] as const;
export type Meter = (typeof METERS)[number];

export const METER_BEATS: Record<Meter, number> = { "4/4": 4, "3/4": 3, "6/8": 3 };

export const isMeter = (v: unknown): v is Meter => (METERS as readonly unknown[]).includes(v);

/**
 * Where the bar lines are. Bars are counted from `origin` (the beat where the current meter
 * began), so the meter can change mid-song on a bar line without shifting later bars.
 * A new clock epoch (start, stop, switching to the DAW's clock) puts the origin back to 0.
 */
export class BarGrid {
  beatsPerBar: number;
  private origin = 0;
  private epoch = -1;

  constructor(meter: Meter = "4/4") {
    this.beatsPerBar = METER_BEATS[meter];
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

  /** 0 on the downbeat, 1, 2, … within the bar. */
  beatInBar(beat: number, epoch: number) {
    this.sync(epoch);
    const b = this.beatsPerBar;
    return (((beat - this.origin) % b) + b) % b;
  }

  /** Switch meter with a bar line at `at` (beats). */
  set(meter: Meter, at: number, epoch: number) {
    this.sync(epoch);
    this.beatsPerBar = METER_BEATS[meter];
    this.origin = at;
  }
}
