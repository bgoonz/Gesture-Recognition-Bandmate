// Gesture timing and intent labels. Pure JS, no DOM, so it can be unit-tested in Node.
// There are no built-in signs: every sign is taught by the user (see classifier.js).

/**
 * Debounces raw per-frame signs: a sign must hold for `dwellMs` before it fires, it fires
 * once (not every frame), and nothing fires within `cooldownMs` of the last firing.
 * A missing hand never fires anything: dropping your hand keeps the chord going.
 */
export class GestureGate {
  constructor({ dwellMs = 200, cooldownMs = 350, releaseMs = 300 } = {}) {
    this.dwellMs = dwellMs;
    this.cooldownMs = cooldownMs;
    this.releaseMs = releaseMs; // the hand must leave a sign this long before it can fire again (F5)
    this.nullSince = null;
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
      // No sign: once that lasts releaseMs, the same sign may fire again when it comes back.
      // (A short blip, e.g. one blurred frame, doesn't count as leaving.)
      this.nullSince ??= now;
      if (now - this.nullSince >= this.releaseMs) this.lastFired = null;
      return { fired: null, candidate: null, progress: 0 };
    }
    this.nullSince = null;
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
    case "RHYTHM_TOGGLE":
      return `rhythm on/off: ${{ shaker: "shaker", congas: "congas", bassGroove: "bass groove", arp: "arpeggio" }[intent.pattern] ?? intent.pattern}`;
    case "RHYTHM_STOP":
      return "stop rhythms";
    case "NONE":
      return "nothing (rest)";
    default:
      return intent.type;
  }
}

/**
 * F4 stillness check: how fast each hand is moving, in palm lengths per second.
 * Drumming hands move fast; a hand showing a sign pauses. Hands are matched to the
 * previous frame by position.
 */
export class MotionMeter {
  constructor() {
    this.prev = []; // [{ x, y, palm, speed }]
    this.prevT = 0;
  }

  /** @param {{lm:object[], palm:number}[]} hands  @returns {number[]} smoothed speed per hand */
  update(hands, now) {
    const dt = Math.max(0.001, (now - this.prevT) / 1000);
    const cur = hands.map((h) => {
      const x = h.lm[9].x, y = h.lm[9].y;
      let best = null, bestD = Infinity;
      for (const p of this.prev) {
        const d = Math.hypot(p.x - x, p.y - y);
        if (d < bestD) { bestD = d; best = p; }
      }
      const raw = best && dt < 0.5 ? bestD / (h.palm || 0.1) / dt : 0;
      const speed = best ? best.speed * 0.5 + raw * 0.5 : raw;
      return { x, y, palm: h.palm, speed };
    });
    this.prev = cur;
    this.prevT = now;
    return cur.map((c) => c.speed);
  }
}
