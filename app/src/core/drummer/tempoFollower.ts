// Keeps the app's own clock with the drummer. Beats are never skipped or repeated: the clock only
// runs a little faster or slower. Like B-Keeper (Robertson and Plumbley, 2007) it starts from a
// known tempo, so it never has to guess one out of the blue. See docs/plans/drum-triggers-plan.md.
import { median } from "./bands";
import { apart, BeatBelief } from "./beatBelief";

/** The clock it steers: InternalClock. */
export interface SteeredClock {
  readonly bpm: number;
  readonly running: boolean;
  position(t?: number): number;
  setBpm(bpm: number): void;
  /** Start over: beat 0 is at time `at`. */
  startAt(at: number, bpm: number): void;
}

export type FollowState = "waiting" | "following" | "holding";

const SLOWEST = 40;
const FASTEST = 220;
/** A count-in outside these is taken as half or double. */
const COUNT_IN = [50, 190] as const;
const COUNT_IN_HITS = 4;
/** After this long without a hit, the next one starts a new phrase. */
const PAUSE_MS = 2500;
/** Evenly spaced: every gap within this of the middle one. */
const EVEN = 0.13;
/** Below this, the beat isn't clear enough to act on. */
const SURE = 0.5;
/** Being off by less than this is nothing. */
const TOLERANCE_MS = 4;
/**
 * Playing a little behind or ahead of the beat all the time is feel. It is learned slowly and left
 * alone; chasing it would drag the band slower and slower, as the drummer listens to the band too.
 */
const FEEL_MS = 30;
const FEEL_PER_BEAT = 0.05;
/** Over how many beats an error is made up, and the most the tempo bends for it. */
const CATCH_UP_BEATS = 2;
const BEND = 0.12;

const clamp = (v: number, low: number, high: number) => Math.max(low, Math.min(high, v));

export class TempoFollower {
  /** The drummer's tempo: the clock may run faster or slower for a moment to catch up. */
  bpm: number;
  private readonly belief = new BeatBelief();
  /** Hits since the last pause, newest last. */
  private phrase: number[] = [];
  private countedIn = false;
  private known = false;
  /** How far behind the beat the drummer likes to play, in ms. */
  private feel = 0;
  private lastHit = -Infinity;
  private catchUpUntil: number | null = null;

  constructor(
    private readonly o: {
      clock: SteeredClock;
      /** Something is playing in time: the beat may bend but not start over. */
      playing: () => boolean;
      /** Quarter notes between the beats you would clap; null when they are uneven (5/8). */
      pulse: () => number | null;
      /** The tempo to show and keep. */
      onTempo: (bpm: number) => void;
    },
  ) {
    this.bpm = o.clock.bpm;
  }

  /** Forget what was heard: following starts, or the tempo was set by hand. */
  reset() {
    this.bpm = this.o.clock.bpm;
    this.phrase = [];
    this.countedIn = this.known = false;
    this.feel = 0;
    this.lastHit = -Infinity;
    this.catchUpUntil = null;
  }

  state(now: number): FollowState {
    if (!this.known) return "waiting";
    return now - this.lastHit < 8 * (60000 / this.bpm) ? "following" : "holding";
  }

  /** Call often: ends a catch-up in time, whether or not another hit comes. */
  tick(now: number) {
    if (this.catchUpUntil === null || now < this.catchUpUntil) return;
    this.catchUpUntil = null;
    this.o.clock.setBpm(this.bpm);
  }

  /** The drummer hit something at `at`, how loud from 0 to 1. */
  hit(at: number, strength = 1) {
    const { clock } = this.o;
    const before = this.phrase.at(-1);
    if (!clock.running || (before !== undefined && at <= before)) return;
    if (before === undefined || at - before > PAUSE_MS) {
      this.phrase = [];
      this.countedIn = false;
    }
    this.phrase = [...this.phrase.slice(-7), at];
    if (!this.known) {
      this.known = true;
      this.belief.start(this.bpm, clock.position(at) % 1, at - 1);
    }
    this.belief.hit(at, strength);
    const gap = at - this.lastHit;
    this.lastHit = at;
    if (!this.countIn()) this.steer(at, Math.min(1, gap / (60000 / this.bpm)));
  }

  /** The gap between hits when all of them are even, or null. */
  private evenGap(): number | null {
    const { phrase } = this;
    const gaps = phrase.slice(1).map((t, i) => t - phrase[i]);
    const gap = median(gaps);
    return gaps.every((g) => Math.abs(g / gap - 1) <= EVEN) ? (phrase[phrase.length - 1] - phrase[0]) / gaps.length : null;
  }

  /** Four even hits after a pause, with nothing playing: they are beats 1, 2, 3, 4 at the new tempo. */
  private countIn(): boolean {
    const pulse = this.o.pulse();
    if (this.countedIn || pulse === null || this.phrase.length !== COUNT_IN_HITS || this.o.playing()) return false;
    const gap = this.evenGap();
    if (gap === null) return false;
    let period = gap / pulse;
    while (60000 / period < COUNT_IN[0]) period /= 2;
    while (60000 / period > COUNT_IN[1]) period *= 2;
    this.countedIn = true;
    this.catchUpUntil = null;
    this.feel = 0;
    const first = this.phrase.reduce((sum, t, i) => sum + t - i * gap, 0) / COUNT_IN_HITS; // from all four hits
    this.bpm = 60000 / period;
    this.o.clock.startAt(first, this.bpm);
    this.belief.start(this.bpm, this.o.clock.position(this.lastHit) % 1, this.lastHit, { tempoSpread: 0.02, placeSpread: 0.04 });
    this.o.onTempo(this.bpm);
    return true;
  }

  private steer(at: number, beats: number) {
    const { clock } = this.o;
    const { bpm, place, sure } = this.belief.best();
    if (sure < SURE) return;
    this.bpm = clamp(bpm, SLOWEST, FASTEST);
    const period = 60000 / this.bpm;
    // How far the clock is ahead of the drummer.
    const ahead = apart(place, clock.position(at) % 1) * period;
    this.feel = clamp(this.feel + (ahead - this.feel) * FEEL_PER_BEAT * beats, -FEEL_MS, FEEL_MS);
    const off = ahead - this.feel;
    const bent = Math.abs(off) <= TOLERANCE_MS ? period : clamp(period + off / CATCH_UP_BEATS, period * (1 - BEND), period * (1 + BEND));
    clock.setBpm(60000 / bent);
    this.catchUpUntil = bent === period ? null : at + Math.abs(off / (bent - period)) * bent;
    this.o.onTempo(this.bpm);
  }
}
