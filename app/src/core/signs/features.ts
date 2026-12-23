// Hand landmarks -> features for matching, and pose numbers for the knobs.
// Features don't depend on where the hand is, how far from the camera, which hand it is
// (left hands are mirrored) or how it is rolled (so tilt can be a knob).
import type { Feature, Landmark } from "./types";

export interface Pose {
  /** 0 (bottom of frame) .. 1 (top). */
  height: number;
  /** Degrees; positive = leaning to the performer's right. */
  tilt: number;
  /** 0..1 across the performer's view. */
  x: number;
}

/** One hand in one camera frame, as plain data: what a hand tracker reports. */
export interface HandReading {
  lm: Landmark[];
  /** "Left" or "Right", as the camera sees it. */
  handedness: string;
}

export interface Hand extends HandReading {
  feature: Feature;
  pose: Pose;
  /** Palm length (wrist to middle knuckle) in image units, for speed. */
  palm: number;
  /** Camera width / height, to measure movement in the same units across and up. */
  aspect: number;
  /** With "Use both hands for signs" on: the second hand, and the shape of the two together. */
  other?: Hand;
  both?: Feature;
}

function palmFrame(lm: Landmark[], aspect: number) {
  const w = lm[0];
  const m = lm[9];
  const vx = (m.x - w.x) * aspect;
  const vy = m.y - w.y;
  return { w, scale: Math.hypot(vx, vy) || 1, roll: Math.atan2(vx, -vy) };
}

const round = (v: number) => Math.round(v * 1000) / 1000;

export function handPose(lm: Landmark[], aspect = 1): Pose {
  const { roll } = palmFrame(lm, aspect);
  return { height: 1 - (lm[0].y + lm[9].y) / 2, tilt: (-roll * 180) / Math.PI, x: 1 - (lm[0].x + lm[9].x) / 2 };
}

export function handFeature(lm: Landmark[], handedness: string, aspect = 1): Feature {
  const { w, scale, roll } = palmFrame(lm, aspect);
  const c = Math.cos(-roll);
  const s = Math.sin(-roll);
  const flip = handedness === "Left" ? -1 : 1;
  const out: number[] = [];
  for (const p of lm) {
    const x = ((p.x - w.x) * aspect) / scale;
    const y = (p.y - w.y) / scale;
    const z = ((p.z - w.z) * aspect) / scale;
    out.push(round(flip * (x * c - y * s)), round(x * s + y * c), round(z));
  }
  return out;
}

/** Per-hand info for one frame's readings. */
export function frameHands(readings: HandReading[], aspect = 1): Hand[] {
  return readings.map(({ lm, handedness }) => ({
    lm,
    handedness,
    feature: handFeature(lm, handedness, aspect),
    pose: handPose(lm, aspect),
    palm: palmFrame(lm, aspect).scale,
    aspect,
  }));
}
