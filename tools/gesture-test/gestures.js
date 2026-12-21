// Gesture timing and intent labels. Pure JS, no DOM, so it can be unit-tested in Node.
// There are no built-in signs: every sign is taught by the user (see classifier.js).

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
