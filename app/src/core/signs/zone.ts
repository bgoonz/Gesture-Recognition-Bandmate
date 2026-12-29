// "Signs count only above a line": hands below it, where the drums are, are not read at all.
import type { Hand } from "./features";

/** A hand that is up may dip this far under the line (part of the picture's height). */
const DIP = 0.05;
/** A hand that moves further than this (palm lengths) between pictures is another hand. */
const SAME_HAND = 2.5;
/** A hand may drop out of the picture this long. */
const LOST_MS = 250;

export class SignZone {
  private up: { x: number; y: number; at: number }[] = [];

  reset() {
    this.up = [];
  }

  /**
   * The hands that count. `line`: its height, 0 (bottom) to 1 (top). `holding`: a sign that fired
   * is still being shown, so a hand that is up may go below the line to turn a knob down.
   */
  pick(hands: Hand[], line: number, holding: boolean, now: number): Hand[] {
    const known = this.up.filter((u) => now - u.at <= LOST_MS);
    const counts = hands.filter((h) => {
      if (h.pose.height >= line) return true;
      const wasUp = known.some((u) => Math.hypot((h.lm[9].x - u.x) * h.aspect, h.lm[9].y - u.y) <= SAME_HAND * h.palm);
      return wasUp && (holding || h.pose.height >= line - DIP);
    });
    this.up = counts.length ? counts.map((h) => ({ x: h.lm[9].x, y: h.lm[9].y, at: now })) : known;
    return counts;
  }
}
