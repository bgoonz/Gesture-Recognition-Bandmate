// Recording without touching the computer: a step starts once a hand is seen (and, for a held
// shape, once it is still), and its time stands still while no hand is in view. It wraps any
// recorder and gives it a clock that stops, so the recorders themselves don't know about it.
import type { Hand } from "./features";
import { LOST_MS, type Recorder, type RecordingView, type Waiting } from "./recording";

/** How long a hand must stay within STILL_PALMS (palm lengths) to count as still. */
const STILL_MS = 600;
const STILL_PALMS = 0.35;
/** No camera pictures for this long (a hidden window): the time in between doesn't count. */
const GAP_MS = 1000;

const WAITING_TEXT: Record<Waiting, string> = { hand: "Starts when I see your hand", still: "Hold it still to start", paused: "Paused until I see your hand" };

export class HandsFree {
  /** How long the recorder's clock has stood still. */
  private stopped = 0;
  private last: number;
  private seenAt = -Infinity;
  private anchor: { x: number; y: number; since: number } | null = null;
  /** The hand has been still once in this step, so the countdown runs. */
  private steadied = false;
  private paused = false;
  private view: Omit<RecordingView, "waiting"> | null = null;

  constructor(readonly recorder: Recorder, now: number) {
    this.last = now;
  }

  get sign() {
    return this.recorder.sign;
  }
  get done() {
    return this.recorder.done;
  }
  /** Taking samples right now. */
  get capturing() {
    return this.recorder.capturing && !this.paused;
  }

  next(now: number) {
    this.recorder.next(now - this.stopped);
    this.steadied = false;
  }

  result() {
    return this.recorder.result();
  }

  tick(now: number, hands: Hand[]): RecordingView {
    const passed = now - this.last;
    this.last = now;
    if (hands.length) this.seenAt = now;
    this.follow(hands[0], now);
    if (this.recorder.capturing) this.steadied = false; // for the step after this one

    const waiting = this.waitingFor(now);
    if (waiting || passed > GAP_MS) this.stopped += passed;
    if (waiting === "paused" && !this.paused) this.recorder.interrupted?.();
    this.paused = waiting === "paused";
    // Before a step starts, the recorder still says which step it is; its countdown stands still.
    if (waiting !== "paused" || !this.view) this.view = this.recorder.tick(now - this.stopped, hands);
    return waiting ? { ...this.view, capturing: false, countdown: 0, count: WAITING_TEXT[waiting], waiting } : { ...this.view, waiting: null };
  }

  private waitingFor(now: number): Waiting | null {
    const { start, pauseAfter } = this.recorder.needs;
    const unseen = now - this.seenAt;
    if (this.recorder.capturing) return pauseAfter !== null && unseen > pauseAfter ? "paused" : null;
    if (start === "now") return null;
    if (unseen > LOST_MS) return "hand";
    if (start === "still" && !this.steadied) {
      this.steadied = !!this.anchor && now - this.anchor.since >= STILL_MS;
      if (!this.steadied) return "still";
    }
    return null;
  }

  /** Since when the hand has been where it is. */
  private follow(hand: Hand | undefined, now: number) {
    if (!hand) {
      if (now - this.seenAt > LOST_MS) this.anchor = null;
      return;
    }
    const { x, y } = hand.lm[9];
    const moved = this.anchor && Math.hypot((x - this.anchor.x) * hand.aspect, y - this.anchor.y) / (hand.palm || 0.1);
    if (moved === null || moved > STILL_PALMS) this.anchor = { x, y, since: now };
  }
}
