// Remembers which held signs each hand has just shown, so a modifier knows the sign it
// started from, and keeps the shapes around a modifier from firing as signs of their own.
import type { Sign } from "../types";

/** Frames a sign must have been seen in, near the start of a move, to be what the move started from. */
const MIN_READINGS = 3;
/** Where to look for it, around the move's start (which is only known roughly). */
const BEFORE_MS = 500;
const AFTER_MS = 120;
const HISTORY_MS = 3500;
/** A sign counts as put away once it hasn't been seen for this long (the held signs' release time). */
const GONE_MS = 300;

interface HandHistory {
  seen: { t: number; sign: Sign }[];
  /** Since when each sign has been shown without a real break, and when it was last seen. */
  spans: Map<string, { since: number; last: number }>;
  /** Signs that don't count until they are put away, with when they were last seen. */
  muted: Map<string, number>;
}

export class ShownSigns {
  private hands = new Map<number, HandHistory>();

  reset() {
    this.hands.clear();
  }

  /** This frame's tracks, with the held sign each one shows (null: none). */
  update(shown: { track: number; sign: Sign | null }[], now: number) {
    for (const id of [...this.hands.keys()]) if (!shown.some((s) => s.track === id)) this.hands.delete(id);
    for (const { track, sign } of shown) {
      let h = this.hands.get(track);
      if (!h) this.hands.set(track, (h = { seen: [], spans: new Map(), muted: new Map() }));
      if (sign) {
        h.seen.push({ t: now, sign });
        const span = h.spans.get(sign.id);
        if (span && now - span.last < GONE_MS) span.last = now;
        else h.spans.set(sign.id, { since: now, last: now });
        if (h.muted.has(sign.id)) h.muted.set(sign.id, now);
      }
      h.seen = h.seen.filter((s) => now - s.t <= HISTORY_MS);
      for (const [id, last] of h.muted) if (now - last >= GONE_MS) h.muted.delete(id);
    }
  }

  /** Every sign this hand has shown lately. */
  recent(track: number): Sign[] {
    return [...new Set(this.hands.get(track)?.seen.map((s) => s.sign) ?? [])];
  }

  /** The sign a move that began at about `start` started from, and since when it was shown. */
  startOf(track: number, start: number): { sign: Sign; since: number } | null {
    const h = this.hands.get(track);
    if (!h) return null;
    const near = h.seen.filter((s) => s.t >= start - BEFORE_MS && s.t <= start + AFTER_MS);
    for (const { sign } of near.reverse()) {
      if (near.filter((s) => s.sign === sign).length >= MIN_READINGS) return { sign, since: h.spans.get(sign.id)?.since ?? start };
    }
    return null;
  }

  /** Don't count this sign on this hand until it has been put away. */
  mute(track: number, signId: string, now: number) {
    this.hands.get(track)?.muted.set(signId, now);
  }

  isMuted(track: number, signId: string) {
    return this.hands.get(track)?.muted.has(signId) ?? false;
  }
}
