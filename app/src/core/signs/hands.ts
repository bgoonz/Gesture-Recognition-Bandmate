// Which hands count. Normally a sign is made with one hand, the one closest to the camera, and
// the other is left out altogether. With "Use both hands for signs" on, the other hand comes
// along as part of the sign.
import type { Hand } from "./features";
import type { Feature, Landmark } from "./types";

/** Palm bones and their length compared to the palm (wrist to middle knuckle). */
const BONES: [number, number, number][] = [[0, 9, 1], [0, 5, 1], [0, 17, 0.9], [5, 17, 0.75]];
/** The other hand must look this much bigger to take over, so two hands side by side don't swap. */
const TAKE_OVER = 1.15;
/** A hand that jumps further than this (palm lengths) between frames is another hand. */
const SAME_HAND = 2.5;
/** The hand can drop out this long (blur, a stick in the way) before another one counts. */
const LOST_MS = 200;
/** How much the distance between the two hands counts, next to their shapes. */
const APART_WEIGHT = 0.5;

/** How big a hand looks, which says how close it is. Taken over several bones, so tilting it matters less. */
export function apparentSize(lm: Landmark[], aspect = 1): number {
  return Math.max(...BONES.map(([a, b, len]) => Math.hypot((lm[a].x - lm[b].x) * aspect, lm[a].y - lm[b].y) / len));
}

/** Both hands' shapes and where they are from each other, the one further left in the picture first. */
export function bothFeature(a: Hand, b: Hand): Feature {
  const [l, r] = a.lm[9].x <= b.lm[9].x ? [a, b] : [b, a];
  const scale = (l.palm + r.palm) / 2 || 1;
  const apart = (d: number) => Math.round((d / scale) * APART_WEIGHT * 1000) / 1000;
  return [...l.feature, ...r.feature, apart((r.lm[9].x - l.lm[9].x) * l.aspect), apart(r.lm[9].y - l.lm[9].y), 0];
}

/** Keeps to the hand closest to the camera. */
export class ClosestHand {
  private last: { x: number; y: number; size: number; at: number } | null = null;

  reset() {
    this.last = null;
  }

  /** The hand to read (none, or one). With `both`, it carries the other hand along. */
  pick(hands: Hand[], now: number, both = false): Hand[] {
    const sized = hands.map((hand) => ({ hand, size: apparentSize(hand.lm, hand.aspect) })).sort((a, b) => b.size - a.size);
    let chosen = sized[0];
    const { last } = this;
    if (last && now - last.at <= LOST_MS) {
      const away = (h: Hand) => Math.hypot((h.lm[9].x - last.x) * h.aspect, h.lm[9].y - last.y) / last.size;
      const same = sized.filter((s) => away(s.hand) <= SAME_HAND).sort((a, b) => away(a.hand) - away(b.hand))[0];
      if (same && chosen.size < same.size * TAKE_OVER) chosen = same;
      // Our hand dropped out for a moment: the one behind it doesn't take its place.
      else if (!same && chosen && chosen.size < last.size) return [];
    }
    if (!chosen) return [];
    const { hand, size } = chosen;
    this.last = { x: hand.lm[9].x, y: hand.lm[9].y, size, at: now };
    const other = both ? sized.find((s) => s.hand !== hand)?.hand : undefined;
    return [other ? { ...hand, other, both: bothFeature(hand, other) } : hand];
  }
}
