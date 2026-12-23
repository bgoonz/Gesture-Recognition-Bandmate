// Matches a hand's recent movement against the taught movements: nearest take by dynamic
// time warping, a limit per movement learned from its own takes, and a check against the
// recorded drumming so ordinary playing never matches.
import { REST_ID, isMovement, type Sign } from "../types";
import { dtw } from "./dtw";
import { isTwoHanded, shapeOf, type MotionFrame, type MotionTake, type Shape } from "./frames";

export interface Template {
  sign: Sign;
  variant: number;
  shape: Shape;
}

/** One movement (a sign's moving variant) with its limits. */
export interface MovementModel {
  sign: Sign;
  variant: number;
  templates: Template[];
  /** From the takes alone. */
  ownLimit: number;
  /** Lowered so that none of the recorded drumming comes within it. */
  limit: number;
  /** Times the recorded drumming would have set it off with ownLimit. */
  drummingHits: number;
  /** Closest any drumming came, or Infinity. */
  drummingClosest: number;
}

export interface MotionScore {
  sign: Sign;
  variant: number;
  distance: number;
  limit: number;
  /** distance / limit: under 1 is a match. */
  ratio: number;
}

/** Window lengths tried for each take, as fractions of the take's own length. */
const STRETCH = [0.75, 1, 1.33];
/** Least a window must change (weighted units) to be compared at all. */
export const MIN_ACTIVITY = 1.2;
/** Limit for a movement with a single take. */
const ONE_TAKE_LIMIT = 1.4;
const LIMIT_RANGE = [0.5, 2.5] as const;
export const DRUMMING_MARGIN = 0.9;
/** Drumming matches closer together than this count as one. */
const EVENT_MS = 500;

/** The frames of `frames` from `ms` before its last frame, if the track is old enough. */
export function tail(frames: MotionFrame[], ms: number): MotionFrame[] | null {
  if (frames.length < 5) return null;
  const end = frames[frames.length - 1].t;
  if (end - frames[0].t < ms * 0.85) return null;
  let i = frames.length - 1;
  while (i > 0 && frames[i - 1].t >= end - ms) i--;
  const w = frames.slice(i);
  return w.length >= 5 ? w : null;
}

export function ownLimit(shapes: Shape[]): number {
  if (shapes.length < 2) return ONE_TAKE_LIMIT;
  const nn = shapes.map((s, i) => Math.min(...shapes.filter((_, j) => j !== i).map((o) => dtw(s.points, o.points))));
  nn.sort((a, b) => a - b);
  return Math.min(LIMIT_RANGE[1], Math.max(LIMIT_RANGE[0], nn[Math.floor((nn.length - 1) * 0.9)] * 2.5));
}

/** Window lengths (ms) worth trying for these templates, rounded to a frame. */
export function windowLengths(templates: Pick<Template, "shape">[]): number[] {
  const set = new Set<number>();
  for (const t of templates) for (const k of STRETCH) set.add(Math.round((t.shape.ms * k) / 33) * 33);
  return [...set].filter((ms) => ms > 0).sort((a, b) => a - b);
}

/**
 * Best distance from each template to any window of the movement ending at the last frame.
 * Windows that barely change, or whose size is far from the template's, are skipped.
 */
export function templateDistances(frames: MotionFrame[], hand: string, templates: Pick<Template, "shape">[], lengths = windowLengths(templates), anyShape = false): number[] {
  const out = templates.map(() => Infinity);
  if (!templates.length) return out;
  const longest = tail(frames, lengths[lengths.length - 1]) ?? frames;
  const two = templates.some((t) => t.shape.both) && isTwoHanded(longest);
  if (longest.length < 5 || shapeOf(longest, hand, anyShape, two).activity < MIN_ACTIVITY) return out;
  for (const ms of lengths) {
    const w = tail(frames, ms);
    if (!w) continue;
    const one = shapeOf(w, hand, anyShape, false);
    const both = two && isTwoHanded(w) ? shapeOf(w, hand, anyShape, true) : null;
    templates.forEach((t, i) => {
      const shape = t.shape.both ? both : one;
      if (!shape || shape.activity < MIN_ACTIVITY) return;
      const r = ms / Math.max(1, t.shape.ms);
      if (r < 0.7 || r > 1.4) return;
      const a = shape.activity / Math.max(1e-6, t.shape.activity);
      if (a < 0.5 || a > 2) return;
      out[i] = Math.min(out[i], dtw(shape.points, t.shape.points));
    });
  }
  return out;
}

const cache = new WeakMap<MotionTake[], WeakMap<object, MovementModel>>();
const NO_DRUMMING = {};

export class MotionClassifier {
  /** >1 = stricter, <1 = looser (shared with held signs). */
  strictness: number;
  /** The best movement must be clearly closer than the runner-up. */
  margin = 0.8;
  private signs: Sign[] = [];
  private built: MovementModel[] | null = null;
  private lengths: number[] = [];

  constructor({ strictness = 1 } = {}) {
    this.strictness = strictness;
  }

  setSigns(signs: Sign[]) {
    this.signs = signs;
    this.built = null;
  }

  /** What the "just playing" sign is called. */
  get restName(): string {
    return this.signs.find((s) => s.id === REST_ID)?.name ?? "Just playing";
  }

  /** The recorded drumming, as stretches of frames. */
  drumming(): MotionTake[] {
    return this.signs.find((s) => s.id === REST_ID)?.variants.flatMap((v) => v.takes ?? []) ?? [];
  }

  /** Every taught movement. Building one scans the drumming, so results are cached per set of takes. */
  models(): MovementModel[] {
    if (this.built) return this.built;
    const rest = this.signs.find((s) => s.id === REST_ID)?.variants[0]?.takes;
    const restKey = rest ?? NO_DRUMMING;
    const drumming = this.drumming();
    const out: MovementModel[] = [];
    for (const sign of this.signs) {
      if (sign.id === REST_ID) continue;
      sign.variants.forEach((v, variant) => {
        if (!isMovement(v) || !v.takes!.length) return;
        let byRest = cache.get(v.takes!);
        if (!byRest) cache.set(v.takes!, (byRest = new WeakMap()));
        const hit = byRest.get(restKey);
        if (hit) {
          out.push({ ...hit, sign, templates: hit.templates.map((t) => ({ ...t, sign })), variant });
          return;
        }
        const templates = v.takes!.map((take) => ({ sign, variant, shape: shapeOf(take.frames, take.hand) }));
        const own = ownLimit(templates.map((t) => t.shape));
        const scan = scanDrumming(drumming, templates, own);
        const limit = Math.min(own, scan.closest * DRUMMING_MARGIN);
        const model = { sign, variant, templates, ownLimit: own, limit, drummingHits: scan.hits, drummingClosest: scan.closest };
        byRest.set(restKey, model);
        out.push(model);
      });
    }
    this.built = out;
    this.lengths = windowLengths(out.flatMap((m) => m.templates));
    return out;
  }

  get hasMovements() {
    return this.models().length > 0;
  }

  /** Every movement's distance to the motion that ends at the last frame, best first. */
  score(frames: MotionFrame[], hand: string): MotionScore[] {
    const models = this.models();
    if (!models.length) return [];
    const templates = models.flatMap((m) => m.templates);
    const d = templateDistances(frames, hand, templates, this.lengths);
    let k = 0;
    const scores = models.map((m) => {
      const distance = Math.min(...m.templates.map(() => d[k++]));
      const limit = m.limit / this.strictness;
      return { sign: m.sign, variant: m.variant, distance, limit, ratio: distance / limit };
    });
    return scores.sort((a, b) => a.ratio - b.ratio);
  }

  /** The movement that matches, if one clearly does. Synonyms of the same sign don't compete. */
  match(frames: MotionFrame[], hand: string): MotionScore | null {
    const scores = this.score(frames, hand);
    const best = scores[0];
    if (!best || best.ratio > 1) return null;
    const rival = scores.find((s) => s.sign !== best.sign);
    return !rival || best.ratio <= rival.ratio * this.margin ? best : null;
  }
}

/** Run the templates over recorded stretches that must not match (drumming, or leaving a sign). */
export function scanDrumming(drumming: MotionTake[], templates: Pick<Template, "shape">[], limit: number, anyShape = false) {
  let closest = Infinity;
  let hits = 0;
  const lengths = windowLengths(templates);
  for (const take of drumming) {
    let lastHit = -Infinity;
    // Every other frame is plenty: a match lasts several frames.
    for (let end = 5; end <= take.frames.length; end += 2) {
      const upto = take.frames.slice(Math.max(0, end - 120), end);
      const d = Math.min(...templateDistances(upto, take.hand, templates, lengths, anyShape));
      if (d < closest) closest = d;
      const t = upto[upto.length - 1].t;
      if (d <= limit && t - lastHit > EVENT_MS) hits++;
      if (d <= limit) lastHit = t;
    }
  }
  return { closest, hits };
}

/** The stretch of `frames` that best matches any template: for picking a take out of a longer recording. */
export function bestSegment(frames: MotionFrame[], hand: string, templates: Template[]): { distance: number; from: number; to: number } | null {
  let best: { distance: number; from: number; to: number } | null = null;
  const lengths = windowLengths(templates);
  for (let end = 5; end <= frames.length; end++) {
    const upto = frames.slice(0, end);
    for (const ms of lengths) {
      const w = tail(upto, ms);
      if (!w) continue;
      const shape = shapeOf(w, hand);
      if (shape.activity < MIN_ACTIVITY) continue;
      for (const t of templates) {
        const r = ms / Math.max(1, t.shape.ms);
        if (r < 0.7 || r > 1.4) continue;
        const d = dtw(shape.points, t.shape.points);
        if (!best || d < best.distance) best = { distance: d, from: end - w.length, to: end };
      }
    }
  }
  return best;
}

/** The limit a movement's takes would get on their own (for checking takes while recording). */
export const limitForTakes = (takes: MotionTake[]) => ownLimit(takes.map((t) => shapeOf(t.frames, t.hand)));
