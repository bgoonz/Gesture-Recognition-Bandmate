// Turning a few seconds of recorded hands into one take: find the part where the hand moved.
import type { Hand } from "../features";
import type { Feature } from "../types";
import { MIN_ACTIVITY } from "./classifier";
import { activity, isTwoHanded, motionNumbers, type MotionFrame, type MotionTake } from "./frames";
import { HandTracks } from "./tracks";

/** One hand's frames during a capture, with its held-sign feature per frame. */
export interface Capture {
  hand: string;
  frames: MotionFrame[];
  features: Feature[];
  /** The shape of both hands together, on the frames that had two. */
  both: (Feature | undefined)[];
}

/** Collects each hand's frames during a capture. */
export class Captures {
  private readonly tracks = new HandTracks({ historyMs: 1 });
  private readonly byTrack = new Map<number, Capture>();

  reset() {
    this.tracks.reset();
    this.byTrack.clear();
  }

  add(hands: Hand[], now: number) {
    this.tracks.update(hands, now).forEach((t, k) => {
      let c = this.byTrack.get(t.id);
      if (!c) this.byTrack.set(t.id, (c = { hand: t.hand, frames: [], features: [], both: [] }));
      c.frames.push(t.frames[t.frames.length - 1]);
      c.features.push(hands[k].feature);
      c.both.push(hands[k].both);
      c.hand = t.hand;
    });
  }

  list(): Capture[] {
    return [...this.byTrack.values()];
  }
}

/** Part of a capture as a take, with the hand shapes at both ends. */
export function takeFrom(c: Capture, from: number, to: number): MotionTake {
  return { hand: c.hand, frames: c.frames.slice(from, to), start: c.features[from], end: c.features[to - 1], startBoth: c.both[from], endBoth: c.both[to - 1] };
}

/** Per-frame change (weighted units) above which the hand counts as moving. */
const MOVING_STEP = 0.18;

/** The moving part of a capture, with a frame of stillness either side; null if it hardly moved. */
export function trimTake(c: Capture): MotionTake | null {
  const n = c.frames.length;
  if (n < 5) return null;
  const two = isTwoHanded(c.frames);
  const v = motionNumbers(c.frames, c.hand, false, two);
  const step = v.map((x, i) => (i ? Math.sqrt(x.reduce((s, xi, d) => s + (xi - v[i - 1][d]) ** 2, 0)) : 0));
  // A short average, so one jittery frame doesn't count as moving.
  const smooth = step.map((_, i) => (step[i - 1] ?? step[i]) / 4 + step[i] / 2 + (step[i + 1] ?? step[i]) / 4);
  const first = smooth.findIndex((s) => s > MOVING_STEP);
  if (first < 0) return null;
  let last = n - 1;
  while (smooth[last] <= MOVING_STEP) last--;
  const from = Math.max(0, first - 1);
  const to = Math.min(n, last + 2);
  const take = takeFrom(c, from, to);
  const { frames } = take;
  const ms = frames[frames.length - 1].t - frames[0].t;
  if (frames.length < 5 || ms < 150 || ms > 2500 || activity(motionNumbers(frames, c.hand, false, two)) < MIN_ACTIVITY * 1.25) return null;
  return take;
}

/** The capture whose hand moved most. */
export function busiest(captures: Capture[]): Capture | null {
  let best: Capture | null = null;
  let most = -1;
  for (const c of captures) {
    if (c.frames.length < 5) continue;
    const a = activity(motionNumbers(c.frames, c.hand));
    if (a > most) {
      most = a;
      best = c;
    }
  }
  return best;
}
