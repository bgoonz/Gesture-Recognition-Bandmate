// Guided recording: prompts walk through phases (steady, tilt, raise/lower, with the instrument in hand).
// Each phase has a "get ready" countdown, then captures. Samples are kept only at the end.
import { isContinuous } from "../intents/intents";
import type { HandsFile } from "../replay/handsFile";
import type { Hand } from "./features";
import { INSTRUMENT_WORDS, type Instrument } from "./instruments";
import type { MotionTake } from "./motion/frames";
import { HandTracks } from "./motion/tracks";
import { REST_ID, type Feature, type Modifier, type Sign, type Variant } from "./types";

export interface Phase {
  title: string;
  sub: string;
  ms: number;
  ready?: number;
  skippable?: boolean;
  /** Starts once the hand is held still; otherwise as soon as it is seen. */
  still?: boolean;
}

/** What a recording waits for: a hand to start with, that hand to be still, or a hand that went out of view. */
export type Waiting = "hand" | "still" | "paused";
/** What the current step needs from the player's hand. "now": the countdown runs even with nobody in view. */
export interface StepNeeds {
  start: "now" | "hand" | "still";
  /** The step's time stands still once no hand has been in view for this many ms; null: it never does, as a single move can't be stopped halfway. */
  pauseAfter: number | null;
}

/** What the recording guide shows, and changes only a few times per phase (React state). */
export interface RecordingStep {
  step: string;
  title: string;
  sub: string;
  /** The same, to be spoken. */
  say: string;
  capturing: boolean;
  canSkip: boolean;
  waiting: Waiting | null;
}

/** Plus what changes on every frame (drawn without React). */
export interface RecordingView extends RecordingStep {
  progress: number; // 0..1 of the current phase
  /** Seconds until the step starts; 0 once it has, or while waiting for a hand. */
  countdown: number;
  count: string;
}

/** What a recording made: the variant or the modifier with the new takes added, or hands to test the signs on. */
export type Recorded = { hands: HandsFile; message: string } | { variant: Variant; message: string } | { modifier: Modifier; message: string };

/** A guided recording of one way to show a sign, or of a modifier. */
export interface Recorder {
  readonly sign: Sign;
  readonly done: boolean;
  readonly capturing: boolean;
  readonly needs: StepNeeds;
  tick(now: number, hands: Hand[]): Omit<RecordingView, "waiting">;
  /** The hands went out of view for a while: what comes next doesn't follow on from before. */
  interrupted?(): void;
  /** Skip to the next step. */
  next(now: number): void;
  /** What was recorded, and what to tell the player; null if nothing was. */
  result(): Recorded | null;
}

/** Time to get to the instrument before "just playing" starts, and with nothing to get to. */
const GET_THERE_MS = 10000;
const NO_INSTRUMENT_MS = 4000;

/** A hand can drop out this long (blur, something in the way) before it counts as out of view. */
export const LOST_MS = 400;
/** While playing, hands go in and out of view all the time. */
const PLAYING_LOST_MS = 1500;

/** For speaking: names without their quotation marks. */
export const unquoted = (text: string) => text.replaceAll('"', "");
export const secondsLeft = (until: number, now: number) => Math.max(1, Math.ceil((until - now) / 1000));

/** Stretches of "just playing" shorter than this aren't kept as movement. */
const MIN_STREAM_MS = 500;

export function phasesFor(sign: Sign, instrument: Instrument, knobs: { height?: string; tilt?: string } = {}): Phase[] {
  const { inHand, justPlaying } = INSTRUMENT_WORDS[instrument];
  if (sign.id === REST_ID) {
    return [{ title: inHand ? "Play normally" : "Move normally", sub: `${justPlaying} Don't make any of your signs.`, ms: 30000, ready: inHand ? GET_THERE_MS : NO_INSTRUMENT_MS }];
  }
  const phases: Phase[] = [{ title: `Hold "${sign.name}" steady`, sub: "Keep it in view, the way you'd show it while playing.", ms: 3000, ready: 3000, still: true }];
  if (isContinuous(sign.intent)) {
    phases.push({ title: "Now tilt it left and right", sub: `Slowly rock your hand like a dial.${knobs.tilt ? ` (Tilt will control ${knobs.tilt.toLowerCase()}.)` : ""}`, ms: 4000 });
    phases.push({ title: "Now raise and lower it", sub: `Move it slowly up and down.${knobs.height ? ` (Height will control ${knobs.height.toLowerCase()}.)` : ""}`, ms: 4000 });
  } else {
    phases.push({ title: "Now tilt it and move it around a little", sub: "Small changes, so it's recognized even when it's not perfect.", ms: 4000 });
  }
  if (inHand) phases.push({ title: `Now hold it ${inHand}`, sub: "If you'll show it like that while playing. Otherwise press Skip.", ms: 4000, skippable: true, still: true });
  return phases;
}

/** The quickest way to teach a first sign: one held shape, one step. Record more to make it stronger. */
export const firstSignPhases = (): Phase[] => [{ title: "Hold up any hand shape you like", sub: "Hold it there until you hear the beep. Any shape works, as long as you'll remember it.", ms: 3000, ready: 3000, still: true }];

export class RecordingSession implements Recorder {
  readonly rest: boolean;
  buffer: Feature[] = [];
  /** "Just playing" also keeps how each hand moved, to test movement signs against. */
  private readonly tracks = new HandTracks({ historyMs: 1 });
  private readonly streams = new Map<number, MotionTake>();
  /** Movement from before the hands were last out of view. */
  private readonly finished: MotionTake[] = [];
  private i = 0;
  private stage: "ready" | "capture" = "ready";
  private until: number;
  private start = 0;
  private lastAt = 0;
  done = false;

  constructor(
    readonly sign: Sign,
    readonly variant: Variant,
    readonly phases: Phase[],
    now: number,
    /** Samples already recorded in the same go. */
    first: Feature[] = [],
  ) {
    this.buffer.push(...first);
    this.rest = sign.id === REST_ID;
    this.until = now + (phases[0].ready ?? 2000);
  }

  get capturing() {
    return this.stage === "capture";
  }
  get needs(): StepNeeds {
    return { start: this.rest ? "now" : this.phases[this.i]?.still ? "still" : "hand", pauseAfter: this.rest ? PLAYING_LOST_MS : LOST_MS };
  }

  interrupted() {
    this.finished.push(...this.streams.values());
    this.streams.clear();
    this.tracks.reset();
  }

  next(now: number) {
    this.i++;
    if (this.i >= this.phases.length) {
      this.done = true;
      return;
    }
    this.stage = "ready";
    this.until = now + (this.phases[this.i].ready ?? 2000);
  }

  /** Advance with this frame's hands. Signs capture the hand they are given; "just playing" captures every hand. */
  tick(now: number, hands: Hand[]) {
    const ph = this.phases[this.i];
    const view = {
      step: `${this.sign.name} · step ${this.i + 1} of ${this.phases.length}`,
      title: ph.title,
      sub: ph.sub,
      say: this.rest ? `${ph.title}. Don't make any of your signs.` : unquoted(ph.title),
      canSkip: !!ph.skippable || this.phases.length > 1,
    };
    if (this.stage === "ready") {
      if (now >= this.until) {
        this.stage = "capture";
        this.start = now;
        this.until = now + ph.ms;
      }
      const countdown = this.capturing ? 0 : secondsLeft(this.until, now);
      return { ...view, capturing: false, progress: 0, countdown, count: "Get ready…" };
    }
    if (this.rest) {
      this.tracks.update(hands, now).forEach((t) => {
        let s = this.streams.get(t.id);
        if (!s) this.streams.set(t.id, (s = { hand: t.hand, frames: [] }));
        s.frames.push(t.frames[t.frames.length - 1]);
        s.hand = t.hand;
      });
    }
    if (hands.length && now - this.lastAt > 80) {
      if (this.rest) hands.forEach((h) => this.buffer.push(h.feature, ...(h.both ? [h.both] : [])));
      else this.buffer.push(hands[0].both ?? hands[0].feature);
      this.lastAt = now;
    }
    const progress = Math.min(1, (now - this.start) / ph.ms);
    if (now >= this.until) this.next(now);
    return { ...view, capturing: true, progress, countdown: 0, count: "● recording" };
  }

  result() {
    if (!this.buffer.length) return null;
    const streams = [...this.finished, ...this.streams.values()].filter((s) => s.frames.length > 5 && s.frames[s.frames.length - 1].t - s.frames[0].t >= MIN_STREAM_MS);
    const variant: Variant = { ...this.variant, samples: [...this.variant.samples, ...this.buffer] };
    if (this.rest) variant.takes = [...(this.variant.takes ?? []), ...streams];
    const few = this.buffer.length < 15 ? " (few: was your hand in view?)" : "";
    return { variant, message: `Recorded ${this.buffer.length} samples for "${this.sign.name}"${few}.` };
  }
}
