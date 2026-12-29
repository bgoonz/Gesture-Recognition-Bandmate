// Decides when a move has been made, a sign that moves or a modifier: it fires just after the
// move ends (when the match stops getting better), never halfway, once per move.
import type { Modifier, Sign } from "../types";
import type { MotionClassifier, MotionScore } from "./classifier";
import { tail } from "./classifier";
import { activity, motionNumbers, shapeChange, type MotionFrame } from "./frames";
import type { ModifierClassifier, ModifierScore } from "./modifierClassifier";
import { ShownSigns } from "./shown";
import type { Track } from "./tracks";

/** `distance` and `limit`: how close the match was. */
export type MotionFired = { distance: number; limit: number } & (
  | { kind: "sign"; sign: Sign; variant: number; track: number }
  /** `since`: when the sign it modifies was first shown; `start`: when the move began. */
  | { kind: "modifier"; sign: Sign; modifier: Modifier; since: number; start: number; track: number }
);

type Match = ({ kind: "sign" } & MotionScore) | ({ kind: "modifier" } & ModifierScore);

interface TrackState {
  /** `end`: the hand when it matched best, which is where the move ends. */
  pending: (Match & { stale: number; end: MotionFrame }) | null;
  /** After firing: ignore this hand until it pauses, so the way back isn't another sign. */
  settlingSince: number | null;
  settledAt: number;
  /** The last sign this hand made by moving, which a modifier may follow. */
  moved: { sign: Sign; at: number } | null;
  /** The hand as that sign ended, until it changes shape. */
  endedOn: MotionFrame | null;
}

/** Frames without improvement before a match counts as finished. */
const SETTLE_FRAMES = 2;
/** A hand counts as paused when its last STILL_MS changed less than this. */
const STILL_ACTIVITY = 0.6;
const STILL_MS = 200;
/**
 * A hand that changed less than this since a move ended still shows the shape the move ended on.
 * Higher, and a sign much like that shape is sometimes missed when it follows the move at once.
 */
const SAME_SHAPE = 0.5;
/** Give up waiting for a pause after this long. */
const MAX_SETTLE_MS = 2000;
/** A modifier may start this long after a sign that moves has settled. */
const FOLLOW_MS = 1500;

export class MotionSpotter {
  /** No moving sign fires within this long of the last sign (held or moving). */
  cooldownMs = 400;
  private state = new Map<number, TrackState>();
  private lastFiredAt = -Infinity;
  private readonly shown = new ShownSigns();

  constructor(
    private readonly classifier: MotionClassifier,
    private readonly modifiers?: ModifierClassifier,
  ) {}

  reset() {
    this.state.clear();
    this.shown.reset();
  }

  /** Another sign fired: start the shared cooldown. */
  noteFired(now: number) {
    this.lastFiredAt = now;
  }

  /** This hand is finishing a move, so its shape isn't a held sign right now. */
  busy(track: number) {
    const st = this.state.get(track);
    return !!st && (st.settlingSince !== null || st.pending !== null);
  }

  /** This hand still shows a shape its last modifier started or ended on, or its last sign that moves ended on. */
  isMuted(track: number, signId: string) {
    return this.shown.isMuted(track, signId);
  }

  /** The best current match on any hand, for the Train readout. */
  closest: MotionScore | null = null;

  /** `held`: the held sign each track shows this frame, in the same order. */
  update(tracks: Track[], now: number, held: (Sign | null)[] = []): MotionFired | null {
    for (const id of [...this.state.keys()]) if (!tracks.some((t) => t.id === id)) this.state.delete(id);
    this.shown.update(tracks.map((t, i) => ({ track: t.id, sign: held[i] ?? null })), now);
    this.closest = null;
    let fired: MotionFired | null = null;
    tracks.forEach((track, i) => {
      let st = this.state.get(track.id);
      if (!st) this.state.set(track.id, (st = { pending: null, settlingSince: null, settledAt: -Infinity, moved: null, endedOn: null }));
      if (st.settlingSince !== null) {
        // The shapes a modifier passes through or ends on aren't signs of their own. Nor is the one a
        // sign that moves ends on; but another shape right after it is the next sign, so that one counts.
        if (st.endedOn && shapeChange(st.endedOn, latest(track)) > SAME_SHAPE) st.endedOn = null;
        if (held[i] && (!st.moved || st.endedOn)) this.shown.mute(track.id, held[i].id, now);
        if (now - st.settlingSince <= MAX_SETTLE_MS && !isStill(track)) return;
        st.settlingSince = null;
        st.settledAt = now;
      }
      const m = this.match(track, st);
      const p = st.pending;
      // A modifier knows which sign it started from, so it wins over a sign that moves alike.
      if (m && (!p || (m.kind === p.kind ? m.ratio < p.ratio : m.kind === "modifier"))) st.pending = { ...m, stale: 0, end: latest(track) };
      else if (p) p.stale++;
      const done = st.pending;
      if (!done || done.stale < SETTLE_FRAMES) return;
      st.pending = null;
      if (fired || (done.kind === "sign" && now - this.lastFiredAt < this.cooldownMs)) return;
      const { distance, limit } = done;
      if (done.kind === "sign") {
        fired = { kind: "sign", sign: done.sign, variant: done.variant, track: track.id, distance, limit };
        st.moved = { sign: done.sign, at: now };
        st.endedOn = done.end;
      } else {
        const { sign, modifier, since, start } = done;
        fired = { kind: "modifier", sign, modifier, since, start, track: track.id, distance, limit };
        st.moved = null;
        this.shown.mute(track.id, sign.id, now);
        if (held[i]) this.shown.mute(track.id, held[i].id, now);
      }
      st.settlingSince = now;
      this.lastFiredAt = now;
    });
    return fired;
  }

  private match(track: Track, st: TrackState): Match | null {
    // A move already counted must not count again as part of the next one.
    const since = st.settledAt - STILL_MS;
    const frames = track.frames.filter((f) => f.t >= since);
    if (this.modifiers) {
      const { moved } = st;
      const recent = this.shown.recent(track.id);
      const startOf = (start: number) =>
        moved && start <= st.settledAt + FOLLOW_MS ? { sign: moved.sign, since: moved.at } : this.shown.startOf(track.id, start);
      const m = this.modifiers.match(frames, track.hand, moved ? [...recent, moved.sign] : recent, startOf);
      if (m) return { kind: "modifier", ...m };
    }
    if (!this.classifier.hasMovements) return null;
    const scores = this.classifier.score(frames, track.hand);
    if (scores[0] && (!this.closest || scores[0].ratio < this.closest.ratio)) this.closest = scores[0];
    const m = this.classifier.match(frames, track.hand);
    return m && { kind: "sign", ...m };
  }
}

const latest = (track: Track) => track.frames[track.frames.length - 1];

function isStill(track: Track) {
  const w = tail(track.frames, STILL_MS);
  return !w || activity(motionNumbers(w, track.hand)) < STILL_ACTIVITY;
}
