// Teachable signs: nearest-neighbour matching on normalized hand landmarks.
// Pure JS, no DOM, so it runs in Node too.
//
// A sign is { id, name, intent, variants: [{ id, samples: number[][] }] }.
// Variants are synonyms: different hand shapes that mean the same sign.
// The special sign with id REST_ID is "just playing": shapes that must never trigger anything.
//
// Each hand is matched on its own, so either hand can make any sign (and the other hand can
// keep drumming). Features are made independent of:
//   - where the hand is and how far from the camera (moved to the wrist, scaled by palm size)
//   - which hand it is (left hands are mirrored)
//   - how the hand is tilted/rolled (rotated so the palm points up), so tilt can be a knob.

export const REST_ID = "rest";

function palmFrame(lm, aspect) {
  const w = lm[0];
  const m = lm[9]; // middle-finger knuckle
  const vx = (m.x - w.x) * aspect;
  const vy = m.y - w.y;
  const scale = Math.hypot(vx, vy) || 1;
  // Roll: angle of the wrist -> knuckle line away from straight up, in radians.
  // Positive = top of the hand leaning to the image's right.
  const roll = Math.atan2(vx, -vy);
  return { w, scale, roll };
}

/**
 * Pose numbers used for continuous control, in the performer's view (mirror image):
 *   height 0 (bottom of frame) .. 1 (top), tilt in degrees, positive = leaning to their right.
 */
export function handPose(lm, aspect = 1) {
  const { roll } = palmFrame(lm, aspect);
  const cy = (lm[0].y + lm[9].y) / 2;
  return { height: 1 - cy, tilt: (-roll * 180) / Math.PI, x: 1 - (lm[0].x + lm[9].x) / 2 };
}

/** 63 numbers describing one hand's shape. */
export function handFeature(lm, handedness, aspect = 1) {
  const { w, scale, roll } = palmFrame(lm, aspect);
  const c = Math.cos(-roll), s = Math.sin(-roll);
  const flip = handedness === "Left" ? -1 : 1;
  const out = [];
  for (const p of lm) {
    const x = ((p.x - w.x) * aspect) / scale;
    const y = (p.y - w.y) / scale;
    const z = ((p.z - w.z) * aspect) / scale;
    const rx = x * c - y * s;
    const ry = x * s + y * c;
    out.push(round(flip * rx), round(ry), round(z)); // depth doesn't change when mirroring
  }
  return out;
}

const round = (v) => Math.round(v * 1000) / 1000;

/** Per-hand info for one MediaPipe result frame. */
export function frameHands(result, aspect = 1) {
  return (result?.landmarks ?? []).map((lm, i) => {
    const handedness = result.handedness?.[i]?.[0]?.categoryName ?? "Right";
    return { lm, handedness, feature: handFeature(lm, handedness, aspect), pose: handPose(lm, aspect), palm: palmFrame(lm, aspect).scale };
  });
}

function dist(a, b) {
  let s = 0;
  for (let i = 0; i < a.length; i++) {
    const d = a[i] - b[i];
    s += d * d;
  }
  return Math.sqrt(s / 21); // RMS per landmark, in palm lengths
}

export class SignClassifier {
  constructor({ strictness = 1 } = {}) {
    this.strictness = strictness; // >1 = stricter (fewer triggers), <1 = looser
    this.margin = 0.8; // best sign must be clearly closer than the runner-up
    this.signs = [];
    this._limits = null;
  }

  /** Call after samples change, so per-sign limits are recomputed. */
  changed() {
    this._limits = null;
  }

  /**
   * F2: each sign's acceptance distance comes from its own training data: how far its
   * samples are from each other (leave-one-out nearest neighbour, 90th percentile).
   * A sign recorded with lots of tilt and movement gets a wider limit than a tight one.
   */
  limits() {
    if (this._limits) return this._limits;
    const lim = new Map();
    for (const s of this.signs) {
      const all = s.variants.flatMap((v) => v.samples);
      if (all.length < 2) { lim.set(s, 0.35); continue; }
      const step = Math.max(1, Math.floor(all.length / 120)); // cap the work on big sets
      const nn = [];
      for (let i = 0; i < all.length; i += step) {
        let best = Infinity;
        for (let j = 0; j < all.length; j++) if (j !== i) best = Math.min(best, dist(all[i], all[j]));
        nn.push(best);
      }
      nn.sort((a, b) => a - b);
      const p90 = nn[Math.floor(nn.length * 0.9)];
      lim.set(s, Math.min(0.9, Math.max(0.18, p90 * 3)));
    }
    this._limits = lim;
    return lim;
  }

  /**
   * Classify one hand.
   * @returns {{ sign: object|null, rest: boolean, variant: number, distance: number, limit: number, best: object|null, runnerUp: number }}
   *   sign: the matched sign (never the rest sign); rest: the hand looks like "just playing".
   */
  classify(feature) {
    const none = { sign: null, rest: false, variant: -1, distance: Infinity, limit: 0, best: null, runnerUp: Infinity };
    if (!feature) return none;
    // Per sign: mean of its 3 nearest samples (robust to one odd sample), and which variant.
    const scores = [];
    for (const s of this.signs) {
      const ds = [];
      s.variants.forEach((v, vi) => {
        for (const x of v.samples) ds.push([dist(feature, x), vi]);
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
    const clear = !second || first.d <= runnerUp * this.margin;
    const ok = first.d <= limit && clear;
    const isRest = first.s.id === REST_ID;
    return {
      sign: ok && !isRest ? first.s : null,
      rest: ok && isRest,
      variant: first.vi,
      distance: first.d,
      limit,
      best: first.s,
      runnerUp,
    };
  }

  toJSON() {
    return { version: 3, signs: this.signs };
  }

  load(json) {
    if (!json || !Array.isArray(json.signs)) throw new Error("not a signs file");
    if ((json.version ?? 1) < 3) {
      // Older files used a different hand normalization (no rotation, two-hand frames).
      // Their samples can't be reused, so keep the names and actions and ask to re-record.
      this.signs = json.signs.map((s) => ({ id: s.id, name: s.name, intent: s.intent, variants: [{ id: "v1", samples: [] }] }));
      this.changed();
      return { reRecord: true };
    }
    this.signs = json.signs.map((s) => ({ id: s.id, name: s.name, intent: s.intent, variants: s.variants ?? [{ id: "v1", samples: [] }] }));
    this.changed();
    return { reRecord: false };
  }
}

export const sampleCount = (sign) => sign.variants.reduce((n, v) => n + v.samples.length, 0);
