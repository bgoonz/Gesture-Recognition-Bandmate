// Decides when a movement has been made: it fires just after the movement ends (when the
// match stops getting better), never halfway, once per movement.
import type { Sign } from "../types";
import type { MotionClassifier, MotionScore } from "./classifier";
import { activity, motionNumbers } from "./frames";
import type { Track } from "./tracks";
import { tail } from "./classifier";

export interface MotionFired {
  sign: Sign;
  variant: number;
  distance: number;
  track: number;
}

interface TrackState {
  pending: (MotionScore & { stale: number }) | null;
  /** After firing: ignore this hand until it pauses, so the way back isn't another sign. */
  settlingSince: number | null;
}

/** Frames without improvement before a match counts as finished. */
const SETTLE_FRAMES = 2;
/** A hand counts as paused when its last STILL_MS changed less than this. */
const STILL_ACTIVITY = 0.6;
const STILL_MS = 200;
/** Give up waiting for a pause after this long. */
const MAX_SETTLE_MS = 2000;

export class MotionSpotter {
  /** Nothing fires within this long of the last sign (held or moving). */
  cooldownMs = 400;
  private state = new Map<number, TrackState>();
  private lastFiredAt = -Infinity;

  constructor(private readonly classifier: MotionClassifier) {}

  reset() {
    this.state.clear();
  }

  /** Another sign fired: start the shared cooldown. */
  noteFired(now: number) {
    this.lastFiredAt = now;
  }

  /** This track has just made a movement sign and hasn't paused yet. */
  settling(track: number) {
    return this.state.get(track)?.settlingSince != null;
  }

  /** The best current match on any hand, for the Train readout. */
  closest: MotionScore | null = null;

  update(tracks: Track[], now: number): MotionFired | null {
    for (const id of [...this.state.keys()]) if (!tracks.some((t) => t.id === id)) this.state.delete(id);
    this.closest = null;
    if (!this.classifier.hasMovements) return null;
    let fired: MotionFired | null = null;
    for (const track of tracks) {
      let st = this.state.get(track.id);
      if (!st) this.state.set(track.id, (st = { pending: null, settlingSince: null }));
      if (st.settlingSince !== null) {
        if (now - st.settlingSince > MAX_SETTLE_MS || isStill(track)) st.settlingSince = null;
        else continue;
      }
      const scores = this.classifier.score(track.frames, track.hand);
      if (scores[0] && (!this.closest || scores[0].ratio < this.closest.ratio)) this.closest = scores[0];
      const m = this.classifier.match(track.frames, track.hand);
      const p = st.pending;
      if (m && (!p || m.ratio < p.ratio)) st.pending = { ...m, stale: 0 };
      else if (p) p.stale++;
      const done = st.pending;
      if (!done || done.stale < SETTLE_FRAMES) continue;
      st.pending = null;
      if (fired || now - this.lastFiredAt < this.cooldownMs) continue;
      fired = { sign: done.sign, variant: done.variant, distance: done.distance, track: track.id };
      st.settlingSince = now;
      this.lastFiredAt = now;
    }
    return fired;
  }
}

function isStill(track: Track) {
  const w = tail(track.frames, STILL_MS);
  return !w || activity(motionNumbers(w, track.hand)) < STILL_ACTIVITY;
}
