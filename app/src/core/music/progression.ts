// Chord progressions: a list of scale degrees that loops, changing chord on bar lines.
import type { Clock } from "../clock/clock";
import { LOOKAHEAD_MS } from "../scheduler/scheduler";
import type { BarGrid } from "./meter";
import type { Mode } from "./theory";

export interface ProgressionStep {
  /** Scale degree, 0 = I … 6 = VII. */
  degree: number;
  bars: number;
}
export type Progression = readonly ProgressionStep[];

export const MAX_STEPS = 32;
export const MAX_BARS_PER_CHORD = 8;

const oneBarEach = (...degrees: number[]): Progression => degrees.map((d) => ({ degree: d - 1, bars: 1 }));
const BLUES: Progression = [
  { degree: 0, bars: 4 }, { degree: 3, bars: 2 }, { degree: 0, bars: 2 },
  { degree: 4, bars: 1 }, { degree: 3, bars: 1 }, { degree: 0, bars: 2 },
];

/** Progressions with a name. Where the usual choice differs in a minor key, so does the entry. */
export const NAMED_PROGRESSIONS = {
  pop: { major: oneBarEach(1, 5, 6, 4), minor: oneBarEach(1, 6, 3, 7) },
  fifties: { major: oneBarEach(1, 6, 4, 5), minor: oneBarEach(1, 6, 4, 5) },
  folk: { major: oneBarEach(1, 4, 5, 1), minor: oneBarEach(1, 4, 5, 1) },
  jazz: { major: [...oneBarEach(2, 5), { degree: 0, bars: 2 }], minor: [...oneBarEach(2, 5), { degree: 0, bars: 2 }] },
  blues: { major: BLUES, minor: BLUES },
} as const satisfies Record<string, Record<Mode, Progression>>;
export type ProgressionName = keyof typeof NAMED_PROGRESSIONS;
export const PROGRESSION_NAMES = Object.keys(NAMED_PROGRESSIONS) as ProgressionName[];

export const sameProgression = (a: Progression | null, b: Progression | null) => JSON.stringify(a) === JSON.stringify(b);

/** The first named progression that isn't the one playing, for "play a chord progression" with no details. */
export function pickProgression(mode: Mode, playing: Progression | null): Progression {
  const all = PROGRESSION_NAMES.map((n) => NAMED_PROGRESSIONS[n][mode]);
  return all.find((p) => !sameProgression(p, playing)) ?? all[0];
}

/** Check a progression from outside (the AI, a command); throws with a reason. */
export function parseProgression(raw: unknown): Progression {
  if (!Array.isArray(raw) || raw.length < 1 || raw.length > MAX_STEPS) throw new Error(`give 1 to ${MAX_STEPS} chords`);
  return raw.map((x: { degree?: unknown; bars?: unknown }) => {
    const degree = Number(x?.degree);
    const bars = Number(x?.bars ?? 1);
    if (!Number.isInteger(degree) || degree < 1 || degree > 7) throw new Error("each chord's degree must be 1 to 7");
    if (!Number.isInteger(bars) || bars < 1 || bars > MAX_BARS_PER_CHORD) throw new Error(`each chord lasts 1 to ${MAX_BARS_PER_CHORD} whole bars`);
    return { degree: degree - 1, bars };
  });
}

/**
 * Plays a progression in time with everything else. Run tick() from the scheduler BEFORE the
 * pattern player's, so the bass and arpeggio on a downbeat already follow the new chord.
 */
export class ProgressionPlayer {
  private steps: Progression | null = null;
  private queued: Progression | null = null;
  private stopping = false;
  private index = 0;
  private barsLeft = 0;
  private bar: number | null = null; // the bar line handled last, in beats
  private epoch = -1;

  constructor(
    private readonly o: {
      clock: Clock;
      bars: BarGrid;
      /** Sound a chord (null = chords off); `at` is the time to stamp it with. */
      play: (degree: number | null, at: number) => void;
      onChange?: () => void;
      now?: () => number;
    },
  ) {}

  private get now() {
    return this.o.now?.() ?? performance.now();
  }

  /** What is playing, or about to. Null once a stop has been asked for. */
  get current(): Progression | null {
    return this.stopping ? null : (this.queued ?? this.steps);
  }

  /** Waiting for the next bar to start or stop. */
  get pending(): "starts" | "stops" | null {
    return this.stopping ? "stops" : this.queued ? "starts" : null;
  }

  /** The chord that comes on the next bar line, or null if none changes there. */
  get upcoming(): number | null {
    if (!this.steps || this.pending || this.barsLeft > 1) return null;
    const next = this.steps[(this.index + 1) % this.steps.length].degree;
    return next === this.steps[this.index].degree ? null : next;
  }

  /** Start (or replace the one playing) on the next bar. */
  start(p: Progression) {
    this.queued = p;
    this.stopping = false;
    if (!this.steps) this.bar = null;
    this.o.onChange?.();
  }

  /** Chords off on the next bar. */
  stopAtBar() {
    if (!this.current) return;
    if (this.steps) this.stopping = true;
    this.queued = null;
    this.o.onChange?.();
  }

  /** Let go now, leaving the sounding chord alone (a sign took over, or panic). */
  release() {
    this.steps = this.queued = null;
    this.stopping = false;
    this.bar = null;
  }

  tick() {
    const { clock, bars } = this.o;
    if ((!this.steps && !this.queued) || !clock.running) return;
    if (clock.epoch !== this.epoch) {
      this.epoch = clock.epoch;
      this.bar = null; // the timeline jumped: carry on from the next bar line
    }
    const pos = clock.position(this.now);
    // Read the bar length on every tick: a new time signature may have begun on the last bar line.
    // (nextBar is strictly after pos, so remember the bar line to count from: one bar before it.)
    this.bar ??= bars.nextBar(pos, clock.epoch) - bars.beatsPerBar;
    const horizon = this.now + LOOKAHEAD_MS;
    for (let next = this.bar + bars.beatsPerBar; clock.timeAt(next) <= horizon; next += bars.beatsPerBar) {
      this.bar = next;
      if (!this.onBar(clock.timeAt(next))) return;
    }
  }

  /** One bar line. Returns false when the progression is over. */
  private onBar(at: number): boolean {
    if (this.stopping) {
      this.release();
      this.o.play(null, at);
      this.o.onChange?.();
      return false;
    }
    if (this.queued) {
      this.steps = this.queued;
      this.queued = null;
      this.index = 0;
    } else if (--this.barsLeft > 0) {
      this.o.onChange?.();
      return true;
    } else this.index = (this.index + 1) % this.steps!.length;
    const step = this.steps![this.index];
    this.barsLeft = step.bars;
    this.o.play(step.degree, at);
    this.o.onChange?.();
    return true;
  }
}
