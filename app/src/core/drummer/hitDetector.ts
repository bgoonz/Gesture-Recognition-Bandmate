// Finds drum hits, claps and taps in the microphone, block by block, and leaves out the app's own
// sound. It compares loudness only; no sound is kept. Why this method: docs/plans/drum-triggers-plan.md.
import { BANDS, BLOCK, fromDb, median, toDb } from "./bands";
import { MAX_DELAY_MS, UNKNOWN_ECHO, type Echo } from "./echo";

/** The quietest hit that counts, in dB, from the "Hit sensitivity" setting (0 to 100). */
export const quietestHit = (sensitivity: number) => -15 - 0.6 * sensitivity;

/** What a hit sounds like: how its loudness is spread over the bands, at the start and just after (dB, 0 = all of it). */
export type HitProfile = number[];

export interface Hit {
  /** When it started, in seconds of audio. */
  time: number;
  /** Loudness, in dB below the loudest the microphone can take. */
  level: number;
  profile: HitProfile;
}

/** A band counts as hit when it gets this much louder than just before. */
const RISE = fromDb(9);
/** A hit is heard in at least this many bands. A note that swells or a whistle isn't. */
const MIN_BANDS = 2;
/** The app's own sound may be this much louder than expected and still be ignored. */
const ECHO_MARGIN = fromDb(8);
const FLOOR_MARGIN = fromDb(4);
/** How much louder than the room a hit must be. */
const ROOM_MARGIN = fromDb(14);
/** How long after its start a hit is listened to, to tell what it is. */
const LISTEN_MS = 30;
const ATTACK_MS = 9;
/** Two hits are at least this far apart: a clap is several bursts, and rooms answer. */
const REFRACTORY_MS = 70;
/** How long the app's own sound rings on in the room, falling by e. */
const RING_MS = 45;
/** How far the app's own sound may slip against the microphone when the computer is busy. */
const SLIP_MS = 60;
/** Quieter bands say nothing more about the sound. */
const QUIETEST = -40;

export class HitDetector {
  /** The quietest hit that counts, in dB. */
  minLevel = quietestHit(50);
  private echo: Echo = UNKNOWN_ECHO;
  private gains: number[] = UNKNOWN_ECHO.gains;
  private readonly length: number;
  private readonly mic: Float32Array[];
  private readonly own: Float32Array[];
  private readonly room = new Float32Array(BANDS).fill(1e-7);
  private readonly expected = new Float32Array(BANDS);
  private block = -1;
  private quietUntil = 0;
  private started: { block: number; expected: Float32Array } | null = null;
  private readonly blockMs: number;

  constructor(rate: number) {
    this.blockMs = (BLOCK / rate) * 1000;
    this.length = Math.ceil((MAX_DELAY_MS + 200) / this.blockMs);
    this.mic = Array.from({ length: this.length }, () => new Float32Array(BANDS));
    this.own = Array.from({ length: this.length }, () => new Float32Array(BANDS));
    this.quietUntil = this.blocks(300); // filters and room noise settle first
  }

  setEcho(echo: Echo) {
    this.echo = echo;
    this.gains = [...echo.gains];
  }

  private blocks(ms: number) {
    return Math.max(1, Math.round(ms / this.blockMs));
  }

  private at(ring: Float32Array[], block: number) {
    return ring[((block % this.length) + this.length) % this.length];
  }

  /** The app's own sound as the microphone should be hearing it in this block, in band `b`. */
  private ownNow(b: number): number {
    const { delayMs } = this.echo;
    const [from, to] = delayMs === null ? [0, this.length - 1] : [this.blocks(Math.max(0, delayMs - 8)) - 1, this.blocks(delayMs + 8)];
    let top = 0;
    for (let i = Math.max(0, from); i <= Math.min(to, this.length - 1); i++) top = Math.max(top, this.at(this.own, this.block - i)[b]);
    return top;
  }

  /** The levels of the next block. Returns a hit once it has been heard long enough to describe. */
  update(mic: ArrayLike<number>, own: ArrayLike<number>): Hit | null {
    const n = ++this.block;
    this.at(this.mic, n).set(mic);
    this.at(this.own, n).set(own);
    const ring = Math.exp(-this.blockMs / RING_MS);
    for (let b = 0; b < BANDS; b++) {
      this.expected[b] = Math.max(this.gains[b] * this.ownNow(b), this.expected[b] * ring);
      // The room: falls quickly to the quietest there is, rises over seconds.
      this.room[b] += (mic[b] - this.room[b]) * (mic[b] < this.room[b] ? 0.05 : 0.0008);
    }
    if (this.started) {
      if (n - this.started.block < this.blocks(LISTEN_MS)) return null;
      const { block, expected } = this.started;
      this.started = null;
      return this.isOwnSound(block) ? null : this.describe(block, expected);
    }
    if (n < this.quietUntil || !this.starts(mic)) return null;
    this.started = { block: n, expected: this.expected.slice() };
    this.quietUntil = n + this.blocks(REFRACTORY_MS);
    return null;
  }

  private starts(mic: ArrayLike<number>): boolean {
    let bands = 0;
    let level = 0;
    for (let b = 0; b < BANDS; b++) {
      let before = 0;
      for (let i = this.blocks(6); i <= this.blocks(22); i++) before = Math.max(before, this.at(this.mic, this.block - i)[b]);
      const quiet = Math.max(before * RISE, this.room[b] * ROOM_MARGIN, this.expected[b] * ECHO_MARGIN, this.echo.floor[b] * FLOOR_MARGIN);
      if (mic[b] <= quiet) continue;
      bands++;
      level += mic[b];
    }
    return bands >= MIN_BANDS && toDb(level) >= this.minLevel;
  }

  /**
   * The "hit" is the app's own sound after all: it differs from what was expected by the same amount
   * in every band. The speakers were turned up since the sound check, or a busy computer let the
   * sound slip a little. Then expect it like that from now on.
   */
  private isOwnSound(start: number): boolean {
    const { delayMs } = this.echo;
    if (delayMs === null) return false;
    const usual = this.blocks(delayMs);
    for (let slip = 0; slip <= this.blocks(SLIP_MS); slip++) {
      for (const delay of slip ? [usual + slip, usual - slip] : [usual]) {
        const louder = delay < 0 ? null : this.louderThanOwn(start, delay);
        if (louder === null || (slip && Math.abs(louder) > 4)) continue;
        this.echo = { ...this.echo, delayMs: delay * this.blockMs };
        if (louder > 0) this.gains = this.gains.map((g) => g * fromDb(louder));
        return true;
      }
    }
    return false;
  }

  /** By how many dB the hit is louder than the app's own sound `delay` blocks ago, or null when it isn't that sound. */
  private louderThanOwn(start: number, delay: number): number | null {
    const listen = this.blocks(LISTEN_MS);
    const louder: number[] = [];
    for (let b = 0; b < BANDS; b++) {
      let heard = 0;
      let own = 0;
      let before = 0;
      for (let i = 0; i < listen; i++) heard = Math.max(heard, this.at(this.mic, start + i)[b]);
      for (let i = -3; i < listen; i++) own = Math.max(own, this.at(this.own, start - delay + i)[b]);
      for (let i = 6; i < 14; i++) before = Math.max(before, this.at(this.own, start - delay - i)[b]);
      if (this.gains[b] > 0 && own > 1e-7 && own > before * 2 && heard > this.room[b] * 4) louder.push(toDb(heard) - toDb(own * this.gains[b]));
    }
    if (louder.length < 3 || Math.max(...louder) - Math.min(...louder) > 7) return null;
    const by = median(louder);
    return by < -4 ? null : by;
  }

  private describe(start: number, expected: Float32Array): Hit {
    const attack = this.blocks(ATTACK_MS);
    const parts = [this.loudness(start, start + attack, expected), this.loudness(start + attack, this.block + 1, expected)];
    const total = parts.flat().reduce((a, b) => a + b, 0) || 1e-12;
    return {
      time: (start * this.blockMs) / 1000,
      level: Math.round(toDb(Math.max(...parts.map((p) => p.reduce((a, b) => a + b, 0)))) * 10) / 10,
      profile: parts.flat().map((p) => Math.round(Math.max(QUIETEST, toDb(p / total)) * 10) / 10),
    };
  }

  /** Average level of each band, without what the app itself was playing. */
  private loudness(from: number, to: number, expected: Float32Array): number[] {
    return Array.from({ length: BANDS }, (_, b) => {
      let sum = 0;
      for (let i = from; i < to; i++) sum += Math.max(0, this.at(this.mic, i)[b] - expected[b]);
      return sum / (to - from);
    });
  }
}
