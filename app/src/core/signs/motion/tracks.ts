// Follows each hand from frame to frame, keeping its recent movement. A hand that drops out
// for a frame or two (blur at the peak of a stroke) keeps its track.
import type { Hand } from "../features";
import { motionFrame, type MotionFrame } from "./frames";

export interface Track {
  id: number;
  frames: MotionFrame[];
  /** "Left" or "Right", by majority, so one misread frame doesn't flip it. */
  hand: string;
  /** The latest reading of this hand (for its held-sign feature). */
  last: Hand;
  lastSeen: number;
}

export class HandTracks {
  /** Frames older than this are dropped. */
  historyMs: number;
  /** A hand missing for longer than this ends its track. */
  gapMs: number;
  tracks: Track[] = [];
  private nextId = 1;
  private votes = new Map<number, number>();

  constructor({ historyMs = 2500, gapMs = 150 } = {}) {
    this.historyMs = historyMs;
    this.gapMs = gapMs;
  }

  reset() {
    this.tracks = [];
    this.votes.clear();
  }

  /** Add this frame's hands; returns the track for each hand, in the same order. */
  update(hands: Hand[], now: number): Track[] {
    this.tracks = this.tracks.filter((t) => now - t.lastSeen <= this.gapMs);
    const frames = hands.map((h) => motionFrame(h.lm, now, h.aspect, h.other?.lm));
    // Greedy nearest match, closest pairs first. A track can move at most ~2 palm lengths per frame gap.
    const pairs: { h: number; t: Track; d: number }[] = [];
    frames.forEach((f, h) => {
      for (const t of this.tracks) {
        const p = t.frames[t.frames.length - 1];
        const d = Math.hypot(p.x - f.x, p.y - f.y) / Math.max(p.palm, f.palm);
        const steps = Math.max(1, (now - t.lastSeen) / 33);
        if (d <= 2.5 * steps) pairs.push({ h, t, d });
      }
    });
    pairs.sort((a, b) => a.d - b.d);
    const out: (Track | null)[] = hands.map(() => null);
    const used = new Set<Track>();
    for (const { h, t } of pairs) {
      if (out[h] || used.has(t)) continue;
      out[h] = t;
      used.add(t);
    }
    return hands.map((hand, i) => {
      let t = out[i];
      if (!t) {
        t = { id: this.nextId++, frames: [], hand: hand.handedness, last: hand, lastSeen: now };
        this.tracks.push(t);
      }
      t.frames.push(frames[i]);
      while (t.frames.length && now - t.frames[0].t > this.historyMs) t.frames.shift();
      t.last = hand;
      t.lastSeen = now;
      const v = Math.max(-15, Math.min(15, (this.votes.get(t.id) ?? 0) + (hand.handedness === "Left" ? -1 : 1)));
      this.votes.set(t.id, v);
      t.hand = v < 0 ? "Left" : v > 0 ? "Right" : hand.handedness;
      return t;
    });
  }
}
