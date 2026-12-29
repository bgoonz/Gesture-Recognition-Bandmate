// "Loop that": works out which of the chords just played make up the phrase, and how long it is.
// Pure functions over positions in beats; the time signature is the same for the whole history.
import type { HeldChord } from "../midi/engine";

/** A chord (or silence) that began at a place in the loop. It sounds until the next one. */
export interface LoopStep {
  bar: number;
  /** Quarter notes after the bar line. */
  beat: number;
  chord: HeldChord | null;
  /** The notes it was heard with. */
  voicing: number[];
}

export interface LoopLayer {
  id: string;
  bars: number;
  steps: LoopStep[];
}

/** Something played by hand, at a position in beats. */
export interface Played {
  pos: number;
  chord: HeldChord | null;
  voicing: number[];
}

export const MAX_LOOP_BARS = 16;

export interface Taking {
  /** The bar line where the phrase ends, in beats. */
  end: number;
  beatsPerBar: number;
  /** What was played before this is in a loop already. */
  since: number;
  /** Exactly this many bars, instead of working it out. */
  bars?: number;
  /** The loop it is a new layer of: its length, and a beat where it began. */
  base?: { bars: number; origin: number } | null;
}

export interface Phrase {
  bars: number;
  steps: LoopStep[];
  /** The bar of the loop to start in, so that it carries on where the playing is. */
  startBar: number;
}

/** The phrase that was just played, or null when there is nothing (new) to loop. */
export function takePhrase(history: readonly Played[], { end, beatsPerBar: bar, since, bars, base }: Taking): Phrase | null {
  const played = inOrder(history).filter((p) => p.pos < end);
  const barsTo = (from: number, to: number) => Math.ceil((to - from) / bar - 1e-6);
  const last = played.at(-1);

  let from: number;
  if (bars) from = end - Math.min(bars, MAX_LOOP_BARS) * bar;
  else {
    const first = phraseStart(played.filter((p) => p.pos >= since), bar);
    if (first === null) return null;
    from = end - barsTo(first, end) * bar;
  }
  // Silence at the end isn't part of it, unless the number of bars was given.
  const until = !bars && last?.chord === null ? end - Math.floor((end - last.pos) / bar + 1e-6) * bar : end;
  const heard = barsTo(from, until);
  const inPhrase = played.filter((p) => p.pos >= from && p.pos < until);
  const needed = inPhrase.length ? Math.floor((inPhrase.at(-1)!.pos - from) / bar + 1e-6) + 1 : 1;

  const round = bars || base ? null : repeatsEvery(inPhrase, from, bar, heard);
  const length = base ? layerLength(base.bars, needed) : (round ?? (bars ? Math.min(bars, MAX_LOOP_BARS) : loopLength(heard, needed)));
  if (needed > length && round === null) from = until - length * bar; // more than fits: the last of it
  const to = Math.min(until, from + length * bar);
  const origin = base?.origin ?? from;

  const steps = new Map<number, LoopStep>();
  const put = (pos: number, { chord, voicing }: Pick<Played, "chord" | "voicing">) => {
    const into = pos - origin;
    const line = Math.floor(into / bar + 1e-6);
    const step = { bar: ((line % length) + length) % length, beat: Math.max(0, into - line * bar), chord, voicing };
    const at = step.bar * bar + step.beat;
    if (chord || !steps.get(at)?.chord) steps.set(at, step);
  };
  const ringing = played.filter((p) => p.pos <= from).at(-1);
  if (ringing?.chord) put(from, ringing);
  played.filter((p) => p.pos >= from && p.pos < to).forEach((p) => put(p.pos, p));
  if (![...steps.values()].some((s) => s.chord)) return null;
  // Over another layer, a chord that is still held ends with the phrase. In a loop of its own it rings on until the first chord comes round.
  if (base && played.filter((p) => p.pos < to).at(-1)?.chord) put(to, { chord: null, voicing: [] });
  return {
    bars: length,
    steps: [...steps].sort(([a], [b]) => a - b).map(([, s]) => s),
    startBar: round === null || until < end ? 0 : heard % round,
  };
}

/** Sorted, and one thing at a time: of two at the same moment, the later one counts. */
function inOrder(history: readonly Played[]): Played[] {
  const sorted = [...history].sort((a, b) => a.pos - b.pos);
  return sorted.filter((p, i) => sorted[i + 1]?.pos !== p.pos);
}

/** The first chord after the last silence of a whole bar or more. */
function phraseStart(played: readonly Played[], bar: number): number | null {
  let start: number | null = null;
  let silentFrom = -Infinity;
  let silent = true;
  for (const { pos, chord } of played) {
    if (chord && (start === null || (silent && pos - silentFrom >= bar))) start = pos;
    if (!chord && !silent) silentFrom = pos;
    silent = !chord;
  }
  return start;
}

/** Played round and round: the number of bars it repeats after, or null. */
function repeatsEvery(played: readonly Played[], from: number, bar: number, heard: number): number | null {
  const inBar = Array.from({ length: heard }, (_, b) =>
    played.filter((p) => Math.floor((p.pos - from) / bar + 1e-6) === b).map((p) => ({ beat: p.pos - from - b * bar, chord: JSON.stringify(p.chord) })),
  );
  type Bar = (typeof inBar)[number];
  // Hands are never exactly on time, so half a beat apart is the same.
  const same = (a: Bar, b: Bar) => a.length === b.length && a.every((x, i) => x.chord === b[i].chord && Math.abs(x.beat - b[i].beat) <= 0.51);
  for (let n = 1; n <= Math.min(heard / 2, MAX_LOOP_BARS); n++) if (inBar.every((x, i) => i < n || same(x, inBar[i - n]))) return n;
  return null;
}

/** The longest usual length that was heard, if it holds everything; or else just what was heard. */
function loopLength(heard: number, needed: number): number {
  const usual = [16, 8, 4, 2, 1].find((n) => n <= heard)!;
  return usual >= needed ? usual : Math.min(heard, MAX_LOOP_BARS);
}

/** A new layer goes round with the first one: as long, or 2 or 4 times as long. */
function layerLength(base: number, needed: number): number {
  const fits = [1, 2, 4].map((k) => k * base).filter((n) => n === base || n <= MAX_LOOP_BARS);
  return fits.find((n) => n >= needed) ?? fits.at(-1)!;
}
