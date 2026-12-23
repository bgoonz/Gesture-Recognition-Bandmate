// Matches a hand's recent move against the modifiers of the sign it has just shown. The sign
// is what protects against drumming, so a modifier compares only how the hand changes, not its
// shape: one move then works from every sign that has the modifier.
import { modifiersFor, sameChange } from "../modifiers";
import type { Modifier, Sign } from "../types";
import { DRUMMING_MARGIN, ownLimit, scanDrumming, templateDistances, windowLengths } from "./classifier";
import { shapeOf, type MotionFrame, type Shape } from "./frames";

export interface ModifierModel {
  modifier: Modifier;
  templates: { shape: Shape }[];
  /** From the takes alone. */
  ownLimit: number;
  /** Lowered so that leaving the sign the ordinary way doesn't match. */
  limit: number;
  /** Times leaving the sign would have set it off with ownLimit. */
  leavingHits: number;
}

export interface ModifierScore {
  sign: Sign;
  modifier: Modifier;
  /** When the sign it modifies was first shown, and when the move began (ms). */
  since: number;
  start: number;
  distance: number;
  limit: number;
  ratio: number;
}

/** What a move that began at `start` started from. */
export type StartOf = (start: number) => { sign: Sign; since: number } | null;

export class ModifierClassifier {
  /** >1 = stricter, <1 = looser (shared with signs). */
  strictness: number;
  /** The best modifier must be clearly closer than the runner-up. */
  margin = 0.8;
  private signs: Sign[] = [];
  private built = new Map<string, ModifierModel>();

  constructor({ strictness = 1 } = {}) {
    this.strictness = strictness;
  }

  setSigns(signs: Sign[]) {
    this.signs = signs;
    this.built.clear();
    for (const s of signs) for (const m of s.modifiers ?? []) if (m.takes.length) this.built.set(m.id, buildModel(m));
  }

  model(modifierId: string) {
    return this.built.get(modifierId) ?? null;
  }

  /** The recorded modifiers that work on a sign. */
  modelsFor(sign: Sign): ModifierModel[] {
    if (!this.built.size) return [];
    return modifiersFor(this.signs, sign).flatMap((m) => this.built.get(m.id) ?? []);
  }

  /** The modifier made by the move that ends at the last frame, if one clearly was. `recent`: signs this hand has shown lately. */
  match(frames: MotionFrame[], hand: string, recent: Sign[], startOf: StartOf): ModifierScore | null {
    const models = [...new Set(recent.flatMap((s) => this.modelsFor(s)))];
    if (!models.length || !frames.length) return null;
    const templates = models.flatMap((m) => m.templates);
    const d = templateDistances(frames, hand, templates, windowLengths(templates), true);
    const end = frames[frames.length - 1].t;
    let k = 0;
    const scores: ModifierScore[] = [];
    for (const m of models) {
      let best = { distance: Infinity, ms: 0 };
      for (const t of m.templates) {
        const distance = d[k++];
        if (distance < best.distance) best = { distance, ms: t.shape.ms };
      }
      const limit = m.limit / this.strictness;
      if (best.distance > limit * 2) continue; // too far to match, or to compete
      const start = end - best.ms;
      const from = startOf(start);
      if (!from || !this.modelsFor(from.sign).includes(m)) continue;
      scores.push({ ...from, modifier: m.modifier, start, distance: best.distance, limit, ratio: best.distance / limit });
    }
    scores.sort((a, b) => a.ratio - b.ratio);
    const [best] = scores;
    if (!best || best.ratio > 1) return null;
    const rival = scores.find((s) => !sameChange(s.modifier.change, best.modifier.change));
    return !rival || best.ratio <= rival.ratio * this.margin ? best : null;
  }
}

function buildModel(modifier: Modifier): ModifierModel {
  const templates = modifier.takes.map((t) => ({ shape: shapeOf(t.frames, t.hand, true) }));
  const own = ownLimit(templates.map((t) => t.shape));
  const scan = scanDrumming(modifier.leaving, templates, own, true);
  return { modifier, templates, ownLimit: own, limit: Math.min(own, scan.closest * DRUMMING_MARGIN), leavingHits: scan.hits };
}
