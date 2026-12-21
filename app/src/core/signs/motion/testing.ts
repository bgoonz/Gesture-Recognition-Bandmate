// Synthetic hands and movements for tests (and for trying the recognizer without a camera).
import { frameHands, type Hand } from "../features";
import type { Landmark } from "../types";
import type { MotionFrame, MotionTake } from "./frames";
import { motionFrame } from "./frames";

/** A hand: wrist at (x, y), palm `size` long, fingers open (1) to curled (0), rolled by `roll` degrees. */
export function handAt(x: number, y: number, { size = 0.08, open = 1, roll = 0, mirror = false } = {}): Landmark[] {
  const pts: [number, number][] = [[0, 0]];
  const bases = [-0.6, -0.3, 0, 0.3, 0.6];
  bases.forEach((b, f) => {
    for (let j = 1; j <= 4; j++) {
      const ext = 0.6 + j * 0.3;
      const curl = 0.6 + (j <= 2 ? j * 0.15 : 0.3 - (j - 2) * 0.2);
      const reach = curl + (ext - curl) * open;
      pts.push([b * (f === 0 ? 1 + j * 0.2 : 1), -reach * (f === 0 ? 0.6 : 1)]);
    }
  });
  // Middle knuckle (index 9) is at 1 palm length straight up when roll = 0.
  pts[9] = [0, -1];
  const a = (roll * Math.PI) / 180;
  return pts.map(([px, py]) => {
    const rx = (px * Math.cos(a) - py * Math.sin(a)) * size;
    const ry = (px * Math.sin(a) + py * Math.cos(a)) * size;
    return { x: x + (mirror ? -rx : rx), y: y + ry, z: 0 };
  });
}

/** One state of the hand along a movement, for u from 0 to 1. */
export type Path = (u: number) => { dx: number; dy: number; open?: number; roll?: number; size?: number };

export interface MoveOptions {
  ms?: number;
  fps?: number;
  x?: number;
  y?: number;
  size?: number;
  hand?: "Left" | "Right";
  /** Random wobble, in palm lengths. */
  noise?: number;
  seed?: number;
  t0?: number;
  /** Warp time: u -> u^warp, so the movement speeds up or slows down partway. */
  warp?: number;
}

/** Simple repeatable random numbers. */
export function rng(seed = 1) {
  let s = seed >>> 0 || 1;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32) * 2 - 1;
}

/** Camera readings of a hand following `path` (positions in palm lengths, +dy = up). */
export function readings(path: Path, o: MoveOptions = {}): { t: number; hand: Hand }[] {
  const { ms = 450, fps = 30, x = 0.5, y = 0.5, size = 0.08, hand = "Right", noise = 0.03, seed = 1, t0 = 0, warp = 1 } = o;
  const r = rng(seed);
  const n = Math.max(2, Math.round((ms / 1000) * fps));
  const out: { t: number; hand: Hand }[] = [];
  for (let i = 0; i <= n; i++) {
    const u = (i / n) ** warp;
    const p = path(u);
    const s = p.size ?? 1;
    const mirror = hand === "Left";
    const dx = (mirror ? -p.dx : p.dx) + r() * noise;
    const lm = handAt(x + dx * size, y - (p.dy + r() * noise) * size, { size: size * s, open: p.open ?? 1, roll: (mirror ? -1 : 1) * (p.roll ?? 0), mirror });
    out.push({ t: t0 + (i * 1000) / fps, hand: frameHands([{ lm, handedness: hand }])[0] });
  }
  return out;
}

export function take(path: Path, o: MoveOptions = {}): MotionTake {
  const rs = readings(path, o);
  return { hand: o.hand ?? "Right", frames: rs.map((r) => motionFrame(r.hand.lm, r.t)) };
}

export const framesOf = (rs: { t: number; hand: Hand }[]): MotionFrame[] => rs.map((r) => motionFrame(r.hand.lm, r.t));

// A few movements.
export const SWIPE_OUT: Path = (u) => ({ dx: 4 * u, dy: 0 });
export const SWIPE_UP: Path = (u) => ({ dx: 0, dy: 4 * u });
export const CIRCLE: Path = (u) => ({ dx: 1.5 * Math.sin(2 * Math.PI * u), dy: 1.5 - 1.5 * Math.cos(2 * Math.PI * u) });
export const OPEN_UP: Path = (u) => ({ dx: 0, dy: 0, open: u });
export const TWIST: Path = (u) => ({ dx: 0, dy: 0, roll: 90 * u });
export const STILL: Path = () => ({ dx: 0, dy: 0 });
/** A stick stroke: a gripping hand going down and back up, `hz` times a second. */
export const strokes = (hz: number, ms: number): Path => (u) => ({ dx: 0.2 * Math.sin(u * 7), dy: -1.5 * Math.abs(Math.sin(Math.PI * hz * (u * ms) / 1000)), open: 0.1 });
