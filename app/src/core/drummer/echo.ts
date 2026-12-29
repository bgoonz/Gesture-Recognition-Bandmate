// How much of the app's own sound the microphone hears, and how late. Measured by the sound
// check: the app plays a few drum taps and compares what it sent with what came back.
import { BANDS, median } from "./bands";

export interface Echo {
  /** From the app's own sound to the microphone hearing it, in ms; null when not known. */
  delayMs: number | null;
  /** Per band: how loud the microphone hears the app's sound, compared to the sound itself (power). */
  gains: number[];
  /** Per band: the loudest the microphone heard of a sound the app can't listen in on (Logic's), else 0 (power). */
  floor: number[];
  /** From the time stamped on a note to the microphone hearing it, in ms. Null when it can't hear the app. */
  roundTripMs: number | null;
}

/** Before any sound check: assume that the microphone hears everything, at any moment. */
export const UNKNOWN_ECHO: Echo = { delayMs: null, gains: Array(BANDS).fill(1), floor: Array(BANDS).fill(0), roundTripMs: null };

/** The levels of one block, in both the microphone and the app's own sound. */
export interface Levels {
  /** performance.now() time. */
  at: number;
  mic: ArrayLike<number>;
  own: ArrayLike<number>;
}

/** When the taps of the sound check are played, in ms. Uneven, so that a delay can't be mistaken for another. */
export const CHECK_TAPS = [0, 190, 320, 550, 720, 970, 1120, 1330] as const;
/** No setup is later than this: it covers Bluetooth speakers. */
export const MAX_DELAY_MS = 450;
/** The sound check lasts from the first tap until the last one can have been heard. */
export const CHECK_MS = CHECK_TAPS[CHECK_TAPS.length - 1] + MAX_DELAY_MS + 150;

/** How suddenly each block gets louder, over all bands (in factors of e). */
function rises(levels: readonly Levels[], of: "mic" | "own"): number[] {
  const quiet = Array.from({ length: BANDS }, (_, b) => median(levels.map((l) => l[of][b])) + 1e-10);
  return levels.map((l, i) => {
    const before = levels[Math.max(0, i - 4)][of];
    let sum = 0;
    for (let b = 0; b < BANDS; b++) sum += Math.max(0, Math.log((l[of][b] + quiet[b]) / (before[b] + quiet[b])));
    return sum;
  });
}

/** A tap of a busy computer may come this much earlier or later than the others (ms). */
const WOBBLE_MS = 6;
/** Counted as heard: this much louder than the quiet (power). */
const HEARD = 10;

/** How long after the taps this sound follows them, or null when it doesn't. */
function lagOf(levels: readonly Levels[], of: "mic" | "own", taps: readonly number[]): number | null {
  const rise = rises(levels, of);
  // The strongest rise within the wobble, by the time on each block: a busy computer drops some.
  const near = (time: number) => {
    let top = 0;
    for (let i = firstFrom(levels, time - WOBBLE_MS); i < levels.length && levels[i].at <= time + WOBBLE_MS; i++) top = Math.max(top, rise[i]);
    return top;
  };
  const step = 2;
  const lags = Array.from({ length: Math.floor(MAX_DELAY_MS / step) }, (_, i) => i * step);
  // A clap during the check must not decide it: no tap counts for more than a clear rise.
  const scores = lags.map((lag) => taps.reduce((sum, t) => sum + Math.min(4, near(t + lag)), 0) / taps.length);
  const top = Math.max(...scores);
  // Within the wobble, all lags score about the same: the middle one is meant.
  const best = scores.indexOf(top);
  let last = best;
  while (last + 1 < scores.length && scores[last + 1] > top * 0.95) last++;
  const lag = (lags[best] + lags[last]) / 2;
  const followed = taps.filter((t) => near(t + lag) > 1).length;
  return followed < taps.length * 0.7 || top < 3 * median(scores) ? null : Math.max(0, lag - BLOCK_MS);
}

/** The rise is steepest a block or so after the sound starts. */
const BLOCK_MS = 3;

/** The first block at or after `time`. */
function firstFrom(levels: readonly Levels[], time: number): number {
  let [low, high] = [0, levels.length];
  while (low < high) {
    const middle = (low + high) >> 1;
    if (levels[middle].at < time) low = middle + 1;
    else high = middle;
  }
  return low;
}

/** The result of a sound check. `taps`: the performance.now() times stamped on the notes that were played. */
export function measureEcho(levels: readonly Levels[], taps: readonly number[]): Echo {
  if (levels.length < 50) return UNKNOWN_ECHO;
  const heardLag = lagOf(levels, "mic", taps);
  const ownLag = lagOf(levels, "own", taps);
  const bands = Array.from({ length: BANDS }, (_, b) => b);
  const peak = (of: "mic" | "own", from: number, ms: number, b: number) => {
    let top = 0;
    for (let i = firstFrom(levels, from - 6); i < levels.length && levels[i].at <= from + ms; i++) top = Math.max(top, levels[i][of][b]);
    return top;
  };
  // Something was heard, but not at one steady delay: the computer was too busy, or a drummer played along.
  const quiet = bands.map((b) => median(levels.filter((l) => l.at < taps[0]).map((l) => l.mic[b])) + 1e-9);
  const sounding = levels.some((l) => bands.some((b) => l.own[b] > 1e-7));
  const unsteady = (heardLag === null || (sounding && ownLag === null)) && taps.filter((t) => bands.filter((b) => peak("mic", t, MAX_DELAY_MS, b) > quiet[b] * HEARD).length >= 2).length >= taps.length * 0.7;
  const [from, ms] = unsteady ? [0, MAX_DELAY_MS] : [heardLag ?? ownLag ?? 0, 40];
  if (!sounding) {
    // Something else makes the sound: only how loud it is can be known.
    const floor = bands.map((b) => (heardLag === null && !unsteady ? 0 : Math.max(...taps.map((t) => peak("mic", t + from, ms, b)))));
    return { delayMs: 0, gains: Array(BANDS).fill(0), floor, roundTripMs: heardLag };
  }
  const gains = bands.map((b) => {
    const own = taps.map((t) => (ownLag === null ? peak("own", t, MAX_DELAY_MS, b) : peak("own", t + ownLag, 40, b)));
    const loud = Math.max(...own) / 10;
    return median(taps.flatMap((t, i) => (own[i] >= loud ? [peak("mic", t + from, ms, b) / (own[i] + 1e-12)] : [])));
  });
  return { delayMs: unsteady ? null : Math.max(0, from - (ownLag ?? 0)), gains, floor: Array(BANDS).fill(0), roundTripMs: unsteady ? null : heardLag };
}

/** The app was heard, but how late isn't clear: the check is worth repeating. */
export const unclear = (e: Echo) => e.delayMs === null;
