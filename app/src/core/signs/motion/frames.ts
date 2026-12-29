// What a moving hand looks like over time: one small record per camera frame, and the
// numbers that are compared between movements. Pure functions, no DOM.
import type { Feature, Landmark } from "../types";

/** One hand in one frame, as saved in a motion sign's takes. Image units, x scaled by the aspect ratio. */
export interface MotionFrame {
  /** ms */
  t: number;
  /** Palm centre (between the wrist and the middle knuckle). */
  x: number;
  y: number;
  /** Palm roll in radians, as the camera sees it. */
  roll: number;
  /** Palm length (wrist to middle knuckle): bigger = nearer the camera. */
  palm: number;
  /** Distance of each fingertip (thumb to little finger) from the palm centre, in palm lengths. */
  tips: number[];
  /** The second hand, when both make the sign. */
  other?: Omit<MotionFrame, "t" | "other">;
}

/** One recorded movement (or a stretch of "just playing"), with the hand that made it. */
export interface MotionTake {
  hand: string;
  frames: MotionFrame[];
  /** The hand shape at the start, as a held-sign feature (for the start-shape check). */
  start?: Feature;
  /** The same for both hands together, when both are used. */
  startBoth?: Feature;
  endBoth?: Feature;
  /** The hand shape at the end (for warning when a modifier ends on another sign). */
  end?: Feature;
}

const TIPS = [4, 8, 12, 16, 20];
const r3 = (v: number) => Math.round(v * 1000) / 1000;

export function motionFrame(lm: Landmark[], t: number, aspect = 1, other?: Landmark[]): MotionFrame {
  const w = lm[0];
  const m = lm[9];
  const vx = (m.x - w.x) * aspect;
  const vy = m.y - w.y;
  const palm = Math.hypot(vx, vy) || 1e-3;
  const cx = ((w.x + m.x) / 2) * aspect;
  const cy = (w.y + m.y) / 2;
  return {
    t: Math.round(t),
    x: r3(cx),
    y: r3(cy),
    roll: r3(Math.atan2(vx, -vy)),
    palm: r3(palm),
    tips: TIPS.map((i) => r3(Math.hypot(lm[i].x * aspect - cx, lm[i].y - cy) / palm)),
    ...(other ? { other: withoutTime(motionFrame(other, t, aspect)) } : {}),
  };
}

const withoutTime = ({ x, y, roll, palm, tips }: MotionFrame) => ({ x, y, roll, palm, tips });

/** Both hands make this movement (the second may drop out for a few frames). */
export const isTwoHanded = (frames: MotionFrame[]) => frames.length > 0 && frames.filter((f) => f.other).length >= frames.length * 0.8;

/** Numbers per resampled point: across, up, roll, size, five fingertips. */
export const DIMS = 9;
/** How much each number counts. Positions are in palm lengths, roll in radians. */
export const WEIGHTS = [1, 1, 1.5, 3, 2, 2, 2, 2, 2];
/** Points a movement is resampled to before comparing. */
export const POINTS = 16;

/** Wrap an angle difference into -π..π. */
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/**
 * The weighted numbers for each frame of a movement. Left hands are mirrored, so a sign is
 * taught once for either hand. Position, roll and size are relative to the movement's own
 * average (so where it starts doesn't matter); fingertips are absolute (so the hand shape does),
 * unless `anyShape`: then only how they change counts, so one move works from different shapes.
 */
export function motionNumbers(frames: MotionFrame[], hand: string, anyShape = false, both = false): number[][] {
  if (!frames.length) return [];
  if (both) {
    // The hand further left in the picture first, whichever is closer; neither is mirrored.
    let last = frames.find((f) => f.other)?.other;
    const others = frames.map((f) => ({ t: f.t, ...(last = f.other ?? last)! }));
    const [a, b] = (frames[0].x <= others[0].x ? [frames, others] : [others, frames]).map((f) => motionNumbers(f, "Right", anyShape));
    return a.map((v, i) => [...v, ...b[i]]);
  }
  const mirror = hand === "Left" ? -1 : 1;
  const palm = frames.reduce((s, f) => s + f.palm, 0) / frames.length;
  const r0 = frames[0].roll;
  const raw = frames.map((f) => [
    (mirror * (f.x - frames[0].x)) / palm,
    -(f.y - frames[0].y) / palm,
    mirror * wrap(f.roll - r0),
    Math.log(f.palm / palm),
    ...f.tips,
  ]);
  const relative = anyShape ? DIMS : 4;
  const mean = Array.from({ length: relative }, (_, d) => d).map((d) => raw.reduce((s, v) => s + v[d], 0) / raw.length);
  return raw.map((v) => v.map((x, d) => (d < relative ? x - mean[d] : x) * WEIGHTS[d]));
}

/** How differently a hand is held in two frames (fingers and roll, weighted as above), wherever it is. */
export function shapeChange(a: MotionFrame, b: MotionFrame): number {
  if (!a.other !== !b.other) return Infinity; // one hand, then two
  const one = (p: Omit<MotionFrame, "t" | "other">, q: typeof p) => Math.hypot(wrap(p.roll - q.roll) * WEIGHTS[2], ...p.tips.map((v, i) => (v - q.tips[i]) * WEIGHTS[4 + i]));
  return Math.max(one(a, b), a.other && b.other ? one(a.other, b.other) : 0);
}

/** Resample to `n` points evenly spaced in time (linear interpolation). */
export function resample(frames: MotionFrame[], values: number[][], n = POINTS): number[][] {
  if (values.length === 1) return Array.from({ length: n }, () => [...values[0]]);
  const t0 = frames[0].t;
  const span = frames[frames.length - 1].t - t0 || 1;
  const out: number[][] = [];
  let j = 0;
  for (let i = 0; i < n; i++) {
    const t = t0 + (span * i) / (n - 1);
    while (j < frames.length - 2 && frames[j + 1].t < t) j++;
    const a = frames[j].t;
    const b = frames[j + 1].t;
    const k = b > a ? Math.min(1, Math.max(0, (t - a) / (b - a))) : 0;
    out.push(values[j].map((v, d) => v + (values[j + 1][d] - v) * k));
  }
  return out;
}

/** A movement ready to compare: resampled numbers, how long it took, and how much happened. */
export interface Shape {
  points: number[][];
  ms: number;
  /** Largest weighted change from the first frame, over the whole movement. */
  activity: number;
  /** Both hands are in it: it only compares with another of the same. */
  both: boolean;
}

export function shapeOf(frames: MotionFrame[], hand: string, anyShape = false, both = isTwoHanded(frames)): Shape {
  const values = motionNumbers(frames, hand, anyShape, both);
  return { points: resample(frames, values), ms: frames[frames.length - 1].t - frames[0].t, activity: activity(values), both };
}

/** How far the movement strays from where it began, in weighted units. */
export function activity(values: number[][]): number {
  let best = 0;
  for (const v of values) {
    let s = 0;
    for (let d = 0; d < v.length; d++) s += (v[d] - values[0][d]) ** 2;
    best = Math.max(best, s);
  }
  return Math.sqrt(best);
}
