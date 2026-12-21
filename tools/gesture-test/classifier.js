// Teachable signs: k-nearest-neighbours on normalized hand landmarks.
// Pure JS, no DOM. A "sign" is { id, name, intent, variants: [{ id, samples: number[][] }] }.
// Variants are synonyms: different hand shapes that mean the same sign (same action).
//
// Features: each hand's 21 landmarks, moved so the wrist is at 0, scaled by palm size,
// and mirrored for left hands, so a sign taught with one hand also works with the other
// and at any distance from the camera. Rotation is kept on purpose (thumb up != thumb down).
// Two-handed signs are supported: hands are ordered left-to-right on screen and a sample
// only matches frames with the same number of hands.

export function handFeature(lm, handedness, aspect = 1) {
  const w = lm[0];
  const m = lm[9];
  const scale = Math.hypot((m.x - w.x) * aspect, m.y - w.y) || 1;
  const flip = handedness === "Left" ? -1 : 1;
  const out = [];
  for (const p of lm) {
    out.push(round((flip * (p.x - w.x) * aspect) / scale), round((p.y - w.y) / scale), round(((p.z - w.z) * aspect) / scale));
  }
  return out;
}

const round = (v) => Math.round(v * 1000) / 1000;

/** Feature vector for a whole frame (1 or 2 hands), or null with no hands. */
export function frameFeature(result, aspect = 1) {
  const hands = (result?.landmarks ?? []).map((lm, i) => ({ lm, hd: result.handedness?.[i]?.[0]?.categoryName }));
  if (!hands.length) return null;
  hands.sort((a, b) => a.lm[0].x - b.lm[0].x);
  return hands.flatMap((h) => handFeature(h.lm, h.hd, aspect));
}

function distance(a, b) {
  let s = 0;
  for (let i = 0; i < a.length; i++) {
    const d = a[i] - b[i];
    s += d * d;
  }
  return Math.sqrt(s / (a.length / 63)); // per-hand scale, so 2-hand signs use the same threshold
}

export class SignClassifier {
  constructor({ k = 5, tolerance = 1.0 } = {}) {
    this.k = k;
    this.tolerance = tolerance; // max distance to the nearest sample that still counts as a match
    this.signs = [];
  }

  /**
   * @param {number[]} feature
   * @returns {{ sign: object|null, distance: number, votes: number, best: object|null }}
   *   sign is null when nothing is close enough ("unknown").
   */
  classify(feature) {
    if (!feature) return { sign: null, variant: -1, distance: Infinity, votes: 0, best: null };
    const near = [];
    for (const s of this.signs) {
      s.variants.forEach((v, vi) => {
        for (const x of v.samples) {
          if (x.length !== feature.length) continue;
          near.push({ s, vi, d: distance(feature, x) });
        }
      });
    }
    if (!near.length) return { sign: null, variant: -1, distance: Infinity, votes: 0, best: null };
    near.sort((a, b) => a.d - b.d);
    // Vote among the k nearest that are reasonably close, so a sign with few samples
    // isn't outvoted by far-away samples of other signs.
    const close = near.slice(0, this.k).filter((n) => n.d <= this.tolerance * 1.5);
    const top = close.length ? close : near.slice(0, 1);
    const tally = new Map();
    for (const { s, d } of top) tally.set(s, (tally.get(s) ?? 0) + 1 / (d + 0.05));
    let best = null, bestScore = -1;
    for (const [s, score] of tally) if (score > bestScore) { best = s; bestScore = score; }
    const votes = top.filter((t) => t.s === best).length;
    const closest = near.find((n) => n.s === best);
    const d = closest.d;
    const ok = d <= this.tolerance && votes >= Math.ceil(top.length / 2);
    return { sign: ok ? best : null, variant: closest.vi, distance: d, votes, best };
  }

  toJSON() {
    return { version: 2, signs: this.signs };
  }

  load(json) {
    if (!json || !Array.isArray(json.signs)) throw new Error("not a signs file");
    this.signs = json.signs.map((s) => ({
      id: s.id,
      name: s.name,
      intent: s.intent,
      // version 1 files had one `samples` list per sign: that becomes the first variant
      variants: s.variants ?? [{ id: "v1", samples: s.samples ?? [] }],
    }));
  }
}

export const sampleCount = (sign) => sign.variants.reduce((n, v) => n + v.samples.length, 0);

/** Everything a sign can be bound to. Data, so the UI builds its menu from it. */
export const INTENT_CHOICES = [
  ...["I", "II", "III", "IV", "V", "VI", "VII"].map((r, i) => ({ label: `Chord ${r}`, intent: { type: "SET_CHORD", degree: i } })),
  { label: "Chord off", intent: { type: "CHORD_OFF" } },
  { label: "Drone on/off", intent: { type: "DRONE_TOGGLE" } },
  { label: "Stop all (panic)", intent: { type: "STOP_ALL" } },
  ...[1, 2, 3, 4, 5, 6, 7, 8].map((n) => ({ label: `Ableton scene ${n}`, intent: { type: "SET_SCENE", scene: n } })),
  { label: "Nothing (rest / ignore)", intent: { type: "NONE" } },
];
