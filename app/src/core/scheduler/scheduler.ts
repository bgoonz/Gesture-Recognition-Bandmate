// One scheduler for everything musical. Chord and drone changes, the pattern player and the
// internal clock's beat all run from its tick. A quantized change is not sent when the bar
// arrives: it is handed out LOOKAHEAD_MS before it, with the bar's time as the MIDI timestamp,
// so Web MIDI plays it exactly on the downbeat however late the main thread runs.
import type { BarGrid } from "../music/meter";
import type { Clock, Quantize } from "../clock/clock";
import { now as perfNow } from "../clock/clock";

/**
 * How far ahead of its time a musical event is sent (with a timestamp). It has to be longer than
 * the page is ever kept busy (hand tracking, drawing), or notes are missed and the music is choppy.
 */
export const LOOKAHEAD_MS = 150;
/** The timing nudge moves timed MIDI by at most this much. Earlier eats into the head start above. */
export const MAX_NUDGE_MS = 60;
/** Panic is sent again this long after, once everything already queued with a timestamp has played. */
export const PANIC_REPEAT_MS = LOOKAHEAD_MS + MAX_NUDGE_MS + 10;

/** Calls back about every 10 ms. Must keep running when the page is hidden (a Worker does; setInterval does not). */
export interface Ticker {
  start(onTick: () => void): void;
  stop(): void;
}

/** What the MIDI engine needs from the scheduler. */
export interface Schedule {
  /** Run fn at the next beat or bar; `at` is the time to stamp its MIDI with. Right away, with no time, if the clock isn't running or quantize is "none". */
  schedule(quantize: Quantize, fn: (at?: number) => void): void;
  /** Run fn once, `ms` from now. */
  after(ms: number, fn: () => void): void;
}

interface Job {
  beat: number;
  fn: (at?: number) => void;
}

export class Scheduler implements Schedule {
  private jobs: Job[] = [];
  private timed: { at: number; fn: () => void }[] = [];
  private sources: (() => void)[] = [];
  private epoch: number;
  private readonly now: () => number;
  private get bars() {
    return this.o.bars;
  }

  constructor(
    private readonly o: {
      clock: Clock;
      ticker: Ticker;
      now?: () => number;
      /** Bar lines (the time signature); without it, bars are clock.beatsPerBar long. */
      bars?: BarGrid;
      /** The clock's timeline changed (the DAW started, stopped, or fell silent); pending changes were played right away. */
      onRebase?: () => void;
    },
  ) {
    this.now = o.now ?? perfNow;
    this.epoch = o.clock.epoch;
  }

  /** Also run `fn` on every tick (the pattern player, the internal clock's beat). */
  addSource(fn: () => void) {
    this.sources.push(fn);
  }

  start() {
    this.o.ticker.start(() => this.tick());
  }

  dispose() {
    this.o.ticker.stop();
    this.jobs = [];
    this.timed = [];
    this.sources = [];
  }

  schedule(quantize: Quantize, fn: (at?: number) => void) {
    const { clock } = this.o;
    if (!clock.running || quantize === "none") return fn();
    const pos = clock.position(this.now());
    const beat = this.bars
      ? quantize === "beat" ? this.bars.nextPulse(pos, clock.epoch) : this.bars.nextBar(pos, clock.epoch)
      : quantize === "beat" ? Math.ceil(pos + 0.02) : Math.ceil((pos + 0.02) / clock.beatsPerBar) * clock.beatsPerBar;
    this.jobs.push({ beat, fn });
  }

  after(ms: number, fn: () => void) {
    this.timed.push({ at: this.now() + ms, fn });
  }

  /** Drop what is waiting for a bar (panic). Timed calls such as the second panic stay. */
  clearPending() {
    this.jobs = [];
  }

  /** Play everything that is waiting, right now. A stopped or jumping clock must never swallow a change. */
  flush() {
    const all = this.take(() => true);
    all.forEach((j) => j.fn());
  }

  private take(due: (j: Job) => boolean) {
    const taken = this.jobs.filter(due).sort((a, b) => a.beat - b.beat);
    if (taken.length) this.jobs = this.jobs.filter((j) => !taken.includes(j));
    return taken;
  }

  /** Public for tests; the ticker calls it. */
  tick() {
    const { clock } = this.o;
    const t = this.now();
    if (clock.epoch !== this.epoch) {
      this.epoch = clock.epoch;
      this.flush();
      this.o.onRebase?.();
    }
    const horizon = t + LOOKAHEAD_MS;
    this.take((j) => clock.timeAt(j.beat) <= horizon).forEach((j) => j.fn(clock.timeAt(j.beat)));
    const late = this.timed.filter((x) => x.at <= t);
    if (late.length) {
      this.timed = this.timed.filter((x) => x.at > t);
      late.forEach((x) => x.fn());
    }
    this.sources.forEach((s) => s());
  }
}
