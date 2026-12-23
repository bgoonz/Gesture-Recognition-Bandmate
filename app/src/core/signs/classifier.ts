// Nearest-neighbour matching of one hand against the taught signs.
import { REST_ID, type Feature, type Sign } from "./types";

export interface Match {
  /** The matched sign (never the rest sign). */
  sign: Sign | null;
  /** The hand looks like "just playing". */
  rest: boolean;
  variant: number;
  distance: number;
  limit: number;
  /** Closest sign, matched or not (for the Train readout). */
  best: Sign | null;
  runnerUp: number;
}

/** RMS distance per landmark, in palm lengths. */
export function dist(a: Feature, b: Feature) {
  let s = 0;
  if (a.length !== b.length) return Infinity; // one hand never matches two
  for (let i = 0; i < a.length; i++) {
    const d = a[i] - b[i];
    s += d * d;
  }
  return Math.sqrt(s / (a.length / 3));
}

export class SignClassifier {
  /** >1 = stricter (fewer triggers), <1 = looser. */
  strictness: number;
  /** The best sign must be clearly closer than the runner-up. */
  margin = 0.8;
  private signs: Sign[] = [];
  private limitCache: Map<Sign, number> | null = null;

  constructor({ strictness = 1 } = {}) {
    this.strictness = strictness;
  }

  /** Call whenever signs or their samples change. */
  setSigns(signs: Sign[]) {
    this.signs = signs;
    this.limitCache = null;
  }

  /**
   * Each sign's acceptance distance comes from its own samples: the 90th percentile of the
   * leave-one-out nearest-neighbour distance, times 3, clamped. A sign recorded with lots of
   * tilt and movement gets a wider limit than a tight one.
   */
  limits(): Map<Sign, number> {
    if (this.limitCache) return this.limitCache;
    const lim = new Map<Sign, number>();
    for (const s of this.signs) {
      const all = s.variants.flatMap((v) => v.samples);
      if (all.length < 2) {
        lim.set(s, 0.35);
        continue;
      }
      const step = Math.max(1, Math.floor(all.length / 120)); // cap the work on big sets
      const nn: number[] = [];
      for (let i = 0; i < all.length; i += step) {
        let best = Infinity;
        for (let j = 0; j < all.length; j++) if (j !== i) best = Math.min(best, dist(all[i], all[j]));
        nn.push(best);
      }
      nn.sort((a, b) => a - b);
      lim.set(s, Math.min(0.9, Math.max(0.18, nn[Math.floor(nn.length * 0.9)] * 3)));
    }
    this.limitCache = lim;
    return lim;
  }

  /** `both`: the shape of two hands together. A sign made with both wins over one made with a single hand. */
  classify(feature: Feature | null, both?: Feature): Match {
    const two = both && this.nearest(both);
    return two?.sign ? two : this.nearest(feature);
  }

  private nearest(feature: Feature | null): Match {
    const none: Match = { sign: null, rest: false, variant: -1, distance: Infinity, limit: 0, best: null, runnerUp: Infinity };
    if (!feature) return none;
    // Per sign: mean of its 3 nearest samples (robust to one odd sample), and which variant.
    const scores: { s: Sign; d: number; vi: number }[] = [];
    for (const s of this.signs) {
      const ds: [number, number][] = [];
      s.variants.forEach((v, vi) => {
        for (const x of v.samples) if (x.length === feature.length) ds.push([dist(feature, x), vi]);
      });
      if (!ds.length) continue;
      ds.sort((a, b) => a[0] - b[0]);
      const top = ds.slice(0, 3);
      scores.push({ s, d: top.reduce((a, b) => a + b[0], 0) / top.length, vi: ds[0][1] });
    }
    if (!scores.length) return none;
    scores.sort((a, b) => a.d - b.d);
    const [first, second] = scores;
    const limit = (this.limits().get(first.s) ?? 0.35) / this.strictness;
    const runnerUp = second ? second.d : Infinity;
    const ok = first.d <= limit && (!second || first.d <= runnerUp * this.margin);
    const isRest = first.s.id === REST_ID;
    return { sign: ok && !isRest ? first.s : null, rest: ok && isRest, variant: first.vi, distance: first.d, limit, best: first.s, runnerUp };
  }
}
