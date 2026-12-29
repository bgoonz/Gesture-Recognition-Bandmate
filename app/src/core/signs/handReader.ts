// From one camera picture's hands to what they mean: which hand counts, whether it shows a held
// sign or makes a move, and whether that is long and clear enough to act on. The app runs it live
// and the replay (core/replay) runs it on recordings, so a recording gives what playing gave.
import type { Match, SignClassifier } from "./classifier";
import { frameHands, type Hand, type HandReading } from "./features";
import type { GestureGate, MotionMeter } from "./gate";
import type { ClosestHand } from "./hands";
import type { MotionFired } from "./motion/spotter";
import type { MotionSigns } from "./motionSigns";
import { SignZone } from "./zone";

export interface ReadOptions {
  /** A sign can take both hands. */
  bothHands: boolean;
  /** Hands faster than this (palm lengths per second) aren't held signs. */
  motion: number;
  /** Only hands above this height count, 0 (bottom) to 1 (top). Left out or null: every hand. */
  line?: number | null;
  /** False while recording: nothing fires. */
  listen: boolean;
}

export interface Reading {
  /** Every hand in the picture, and the ones that count. */
  inView: Hand[];
  hands: Hand[];
  /** The ones below the line. */
  ignored: Hand[];
  /** The held sign shown now, and the hand that shows it. */
  best: { match: Match; hand: Hand } | null;
  /** The nearest held sign, matched or not. */
  closest: Match | null;
  anyRest: boolean;
  anyMoving: boolean;
  /** The sign whose modifier was just made and whose shape is still shown. */
  muted: Match | null;
  /** The hold: which sign is being held, how far along, and the one that fires now. */
  held: { fired: string | null; candidate: string | null; progress: number };
  /** The move that just finished. */
  moved: MotionFired | null;
}

export class HandReader {
  private readonly zone = new SignZone();
  /** The sign that fired last is still being shown. */
  private holding = false;

  constructor(
    private readonly o: { closestHand: ClosestHand; motion: MotionMeter; classifier: SignClassifier; moves: MotionSigns; gate: GestureGate },
  ) {}

  /** `aspect`: the picture's width / height. */
  read(readings: HandReading[], aspect: number, now: number, { bothHands, motion, line = null, listen }: ReadOptions): Reading {
    const { closestHand, classifier, moves, gate } = this.o;
    const all = frameHands(readings, aspect);
    const inView = line === null ? all : this.zone.pick(all, line, this.holding, now);
    const hands = closestHand.pick(inView, now, bothHands);
    const speeds = this.o.motion.update(hands, now);
    const matches = new Map<Hand, Match>();
    hands.forEach((h, i) => speeds[i] <= motion && matches.set(h, classifier.classify(h.feature, h.both)));

    // Moves first: a hand still finishing one, or showing the shape of its last modifier, isn't read as a held sign.
    const m = moves.update(hands, now, listen, hands.map((h) => matches.get(h)?.sign ?? null));
    const still = m.fired ? [] : hands.filter((h) => !m.busy.has(h) && !m.muted.has(h));
    const r = nearest(still, matches);
    const [muted] = m.muted;
    const held = gate.update(listen ? (r.best?.match.sign?.id ?? null) : null, now);
    if (held.fired) moves.heldFired(now);
    this.holding = !!r.best && r.best.match.sign!.id === gate.lastFired;
    return { inView, hands, ignored: all.filter((h) => !inView.includes(h)), ...r, muted: (muted && matches.get(muted)) ?? null, held, moved: m.fired };
  }
}

/** Which sign (if any) these hands show. */
function nearest(hands: Hand[], matches: Map<Hand, Match>) {
  let best: Reading["best"] = null;
  let closest: Match | null = null;
  let anyRest = false;
  let anyMoving = false;
  const score = (m: Match) => m.distance / (m.limit || 1);
  for (const hand of hands) {
    const match = matches.get(hand);
    if (!match) {
      anyMoving = true; // too fast to be a held sign
      continue;
    }
    if (!closest || score(match) < score(closest)) closest = match;
    if (match.rest) anyRest = true;
    if (match.sign && (!best || score(match) < score(best.match))) best = { match, hand };
  }
  return { best, closest, anyRest, anyMoving };
}
