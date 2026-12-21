// Gesture layer: MediaPipe hand result -> a stable "sign" -> an intent.
// Pure JS, no DOM, so it can be unit-tested in Node.
//
// Signs used by this first test (no teaching yet, that comes with the k-NN step):
//   "count:N"   N raised fingers, summed over both hands (1..7 -> chord I..VII)
//   "fist"      closed fist           -> chord off
//   "thumb_up"  MediaPipe Thumb_Up    -> drone toggle
//   "rock"      MediaPipe ILoveYou    -> stop all / panic

const WRIST = 0;
const FINGERS = [
  // [mcp, pip, tip] for index, middle, ring, pinky
  [5, 6, 8],
  [9, 10, 12],
  [13, 14, 16],
  [17, 18, 20],
];

function dist(a, b, aspect = 1) {
  const dx = (a.x - b.x) * aspect;
  const dy = a.y - b.y;
  const dz = (a.z ?? 0) - (b.z ?? 0);
  return Math.hypot(dx, dy, dz * aspect);
}

/**
 * Which fingers are raised on one hand. Rotation-invariant: a finger is up when its tip
 * is clearly farther from the wrist than its middle joint.
 * @param {{x:number,y:number,z:number}[]} lm 21 landmarks
 * @param {number} aspect video width / height, so x and y distances are comparable
 * @returns {{ thumb: boolean, fingers: boolean[], count: number }}
 */
export function raisedFingers(lm, aspect = 1) {
  const w = lm[WRIST];
  const palm = dist(w, lm[9], aspect); // wrist to middle knuckle, the hand's scale
  const fingers = FINGERS.map(([mcp, pip, tip]) => {
    const tipD = dist(w, lm[tip], aspect);
    const pipD = dist(w, lm[pip], aspect);
    return tipD > pipD * 1.12 && dist(lm[mcp], lm[tip], aspect) > palm * 0.55;
  });
  // Thumb: tip well away from the index knuckle and from the palm's pinky side.
  const thumbOut =
    dist(lm[4], lm[5], aspect) > palm * 0.55 &&
    dist(lm[4], lm[17], aspect) > dist(lm[2], lm[17], aspect) * 1.05 &&
    dist(lm[4], lm[WRIST], aspect) > dist(lm[3], lm[WRIST], aspect);
  const count = fingers.filter(Boolean).length + (thumbOut ? 1 : 0);
  return { thumb: thumbOut, fingers, count };
}

/**
 * One frame's raw sign, or null when no hand is in view.
 * @param {object} result GestureRecognizerResult
 * @param {number} aspect
 */
export function frameSign(result, aspect = 1, { minScore = 0.6 } = {}) {
  const hands = result?.landmarks ?? [];
  if (!hands.length) return null;
  const perHand = hands.map((lm, i) => {
    const cat = result.gestures?.[i]?.[0];
    return {
      category: cat && cat.score >= minScore ? cat.categoryName : "None",
      score: cat?.score ?? 0,
      handedness: result.handedness?.[i]?.[0]?.categoryName ?? "?",
      ...raisedFingers(lm, aspect),
    };
  });
  // Named gestures win over finger counts, only when a single hand makes them.
  if (perHand.length === 1) {
    const h = perHand[0];
    if (h.category === "Thumb_Up") return { sign: "thumb_up", hands: perHand };
    if (h.category === "ILoveYou") return { sign: "rock", hands: perHand };
    if (h.category === "Closed_Fist" || h.count === 0) return { sign: "fist", hands: perHand };
  }
  const total = perHand.reduce((s, h) => s + h.count, 0);
  if (total === 0) return { sign: "fist", hands: perHand };
  return { sign: `count:${total}`, hands: perHand };
}

/**
 * Debounces raw per-frame signs: a sign must hold for `dwellMs` before it fires, it fires
 * once (not every frame), and nothing fires within `cooldownMs` of the last firing.
 * A missing hand never fires anything: dropping your hand keeps the chord going.
 */
export class GestureGate {
  constructor({ dwellMs = 250, cooldownMs = 350 } = {}) {
    this.dwellMs = dwellMs;
    this.cooldownMs = cooldownMs;
    this.candidate = null;
    this.since = 0;
    this.lastFired = null;
    this.lastFiredAt = -Infinity;
  }

  /** @returns {{ fired: string|null, candidate: string|null, progress: number }} */
  update(sign, now) {
    if (sign !== this.candidate) {
      this.candidate = sign;
      this.since = now;
    }
    if (sign === null) {
      // Hand left the frame: allow the same sign to fire again when it comes back.
      this.lastFired = null;
      return { fired: null, candidate: null, progress: 0 };
    }
    const held = now - this.since;
    const progress = Math.min(1, held / this.dwellMs);
    if (held >= this.dwellMs && sign !== this.lastFired && now - this.lastFiredAt >= this.cooldownMs) {
      this.lastFired = sign;
      this.lastFiredAt = now;
      return { fired: sign, candidate: sign, progress: 1 };
    }
    return { fired: null, candidate: sign, progress: sign === this.lastFired ? 1 : progress };
  }
}

const ROMAN = ["I", "II", "III", "IV", "V", "VI", "VII"];

/** Default bindings: sign -> intent. Data, so a later "teach" UI can edit it. */
export const DEFAULT_BINDINGS = {
  ...Object.fromEntries(ROMAN.map((r, i) => [`count:${i + 1}`, { type: "SET_CHORD", degree: i }])),
  fist: { type: "CHORD_OFF" },
  thumb_up: { type: "DRONE_TOGGLE" },
  rock: { type: "STOP_ALL" },
};

export function describeSign(sign) {
  if (!sign) return "no hand";
  if (sign.startsWith("count:")) {
    const n = Number(sign.slice(6));
    return `${n} finger${n === 1 ? "" : "s"}`;
  }
  return { fist: "fist", thumb_up: "thumbs up", rock: "rock / I-love-you" }[sign] ?? sign;
}

export function describeIntent(intent) {
  if (!intent) return "nothing";
  switch (intent.type) {
    case "SET_CHORD":
      return `chord ${ROMAN[intent.degree]}`;
    case "CHORD_OFF":
      return "chord off";
    case "DRONE_TOGGLE":
      return "drone on/off";
    case "STOP_ALL":
      return "stop all";
    case "SET_SCENE":
      return `Ableton scene ${intent.scene}`;
    case "NONE":
      return "nothing (rest)";
    default:
      return intent.type;
  }
}
