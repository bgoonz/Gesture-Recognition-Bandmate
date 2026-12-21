// Timing between "this frame looks like sign X" and "play X".
import type { Hand } from "./features";

/**
 * A sign must hold for dwellMs before it fires; it fires once, not every frame; nothing fires
 * within cooldownMs of the last firing; and the hand must leave a sign for releaseMs before
 * the same sign can fire again. A missing hand never fires: dropping your hand keeps the chord.
 * A frame or two that isn't recognized (blur, a stick in the way) doesn't restart the hold.
 */
export class GestureGate {
  dwellMs: number;
  cooldownMs: number;
  releaseMs: number;
  /** Gaps in recognition shorter than this don't restart the hold. */
  graceMs = 100;
  lastFired: string | null = null;
  private candidate: string | null = null;
  private since = 0;
  private nullSince: number | null = null;
  private gapSince: number | null = null;
  private lastFiredAt = -Infinity;

  constructor({ dwellMs = 200, cooldownMs = 300, releaseMs = 300 } = {}) {
    this.dwellMs = dwellMs;
    this.cooldownMs = cooldownMs;
    this.releaseMs = releaseMs;
  }

  reset() {
    this.lastFired = null;
    this.candidate = null;
    this.gapSince = null;
  }

  update(sign: string | null, now: number): { fired: string | null; candidate: string | null; progress: number } {
    if (sign === null && this.candidate !== null) {
      this.gapSince ??= now;
      if (now - this.gapSince < this.graceMs) {
        // A brief dropout: keep holding, but nothing fires until the sign is seen again.
        this.nullSince ??= now;
        const progress = this.candidate === this.lastFired ? 1 : Math.min(1, (now - this.since) / Math.max(1, this.dwellMs));
        return { fired: null, candidate: this.candidate, progress };
      }
    }
    if (sign !== null) this.gapSince = null;
    if (sign !== this.candidate) {
      this.candidate = sign;
      this.since = now;
    }
    if (sign === null) {
      // One blurred frame doesn't count as leaving.
      this.nullSince ??= now;
      if (now - this.nullSince >= this.releaseMs) this.lastFired = null;
      return { fired: null, candidate: null, progress: 0 };
    }
    this.nullSince = null;
    const held = now - this.since;
    const progress = Math.min(1, held / Math.max(1, this.dwellMs));
    if (held >= this.dwellMs && sign !== this.lastFired && now - this.lastFiredAt >= this.cooldownMs) {
      this.lastFired = sign;
      this.lastFiredAt = now;
      return { fired: sign, candidate: sign, progress: 1 };
    }
    return { fired: null, candidate: sign, progress: sign === this.lastFired ? 1 : progress };
  }
}

/**
 * How fast each hand moves, in palm lengths per second. Drumming hands move fast; a hand
 * showing a sign pauses. Hands are matched to the previous frame by position.
 */
export class MotionMeter {
  private prev: { x: number; y: number; speed: number }[] = [];
  private prevT = 0;

  update(hands: Hand[], now: number): number[] {
    const dt = Math.max(0.001, (now - this.prevT) / 1000);
    const cur = hands.map((h) => {
      const { x, y } = h.lm[9];
      let best: (typeof this.prev)[number] | null = null;
      let bestD = Infinity;
      for (const p of this.prev) {
        const d = Math.hypot(p.x - x, p.y - y);
        if (d < bestD) {
          bestD = d;
          best = p;
        }
      }
      const raw = best && dt < 0.5 ? bestD / (h.palm || 0.1) / dt : 0;
      return { x, y, speed: best ? best.speed * 0.5 + raw * 0.5 : raw };
    });
    this.prev = cur;
    this.prevT = now;
    return cur.map((c) => c.speed);
  }
}
