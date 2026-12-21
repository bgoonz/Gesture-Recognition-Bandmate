import type { Clock } from "../clock/clock";
import type { BarGrid } from "../music/meter";
import { LOOKAHEAD_MS } from "./scheduler";

export interface BarSource {
  clock: Clock;
  bars: BarGrid;
  now?: () => number;
}

/** Hands out each bar line once, LOOKAHEAD_MS early, as the time to stamp its MIDI with. */
export class BarLines {
  private last: number | null = null; // the bar line handed out last, in beats
  private epoch = -1;

  constructor(private readonly o: BarSource) {}

  /** Start again from the next bar line. */
  reset() {
    this.last = null;
  }

  /** The next bar line that is due, or null. Call until null. */
  next(): number | null {
    const { clock, bars } = this.o;
    if (!clock.running) return null;
    if (clock.epoch !== this.epoch) {
      this.epoch = clock.epoch;
      this.last = null; // the timeline jumped: carry on from the next bar line
    }
    const now = this.o.now?.() ?? performance.now();
    // Read the bar length every time: a new time signature may have begun on the last bar line.
    this.last ??= bars.nextBar(clock.position(now), clock.epoch) - bars.beatsPerBar;
    const at = clock.timeAt(this.last + bars.beatsPerBar);
    if (at > now + LOOKAHEAD_MS) return null;
    this.last += bars.beatsPerBar;
    return at;
  }
}

/** Runs things a number of bar lines from now ("back in after four bars"). */
export class BarTimer {
  private jobs: { left: number; fn: (at: number) => void }[] = [];
  private running = false; // inside a job: keep counting from this bar line
  private readonly lines: BarLines;

  constructor(o: BarSource) {
    this.lines = new BarLines(o);
  }

  /** Run fn on the `bars`th bar line from now (1 = the next one). */
  after(bars: number, fn: (at: number) => void) {
    if (!this.jobs.length && !this.running) this.lines.reset();
    this.jobs.push({ left: bars, fn });
  }

  clear() {
    this.jobs = [];
  }

  tick() {
    if (!this.jobs.length) return;
    for (let at = this.lines.next(); at !== null; at = this.lines.next()) {
      this.jobs.forEach((j) => j.left--);
      const due = this.jobs.filter((j) => j.left <= 0);
      this.jobs = this.jobs.filter((j) => j.left > 0);
      this.running = true;
      for (const j of due) j.fn(at);
      this.running = false;
      if (!this.jobs.length) return;
    }
  }
}
