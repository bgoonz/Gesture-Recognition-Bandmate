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
}

/** What the recording guide shows, and changes only a few times per phase (React state). */
export interface RecordingStep {
  step: string;
  title: string;
  sub: string;
  capturing: boolean;
  canSkip: boolean;
}

/** Plus what changes on every frame (drawn without React). */
export interface RecordingView extends RecordingStep {
  progress: number; // 0..1 of the current phase
  count: string;
}

/** What a recording made: the variant or the modifier with the new takes added, or hands to test the signs on. */
export type Recorded = { hands: HandsFile; message: string } | { variant: Variant; message: string } | { modifier: Modifier; message: string };

/** A guided recording of one way to show a sign, or of a modifier. */
export interface Recorder {
  readonly sign: Sign;
  readonly done: boolean;
  readonly capturing: boolean;
  tick(now: number, hands: Hand[]): RecordingView;
  /** Skip to the next step. */
  next(now: number): void;
  /** What was recorded, and what to tell the player; null if nothing was. */
  result(): Recorded | null;
}

/** Stretches of "just playing" shorter than this aren't kept as movement. */
const MIN_STREAM_MS = 500;

export function phasesFor(sign: Sign, instrument: Instrument, knobs: { height?: string; tilt?: string } = {}): Phase[] {
  const { inHand, justPlaying } = INSTRUMENT_WORDS[instrument];
  if (sign.id === REST_ID) {
    return [{ title: inHand ? "Play normally" : "Move normally", sub: `${justPlaying} Don't make any of your signs.`, ms: 30000, ready: 4000 }];
  }
  const phases: Phase[] = [{ title: `Hold "${sign.name}" steady`, sub: "Keep it in view, the way you'd show it while playing.", ms: 3000, ready: 3000 }];
  if (isContinuous(sign.intent)) {
    phases.push({ title: "Now tilt it left and right", sub: `Slowly rock your hand like a dial.${knobs.tilt ? ` (Tilt will control ${knobs.tilt.toLowerCase()}.)` : ""}`, ms: 4000 });
    phases.push({ title: "Now raise and lower it", sub: `Move it slowly up and down.${knobs.height ? ` (Height will control ${knobs.height.toLowerCase()}.)` : ""}`, ms: 4000 });
  } else {
    phases.push({ title: "Now tilt it and move it around a little", sub: "Small changes, so it's recognized even when it's not perfect.", ms: 4000 });
  }
  if (inHand) phases.push({ title: `Now hold it ${inHand}`, sub: "If you'll show it like that while playing. Otherwise press Skip.", ms: 4000, skippable: true });
  return phases;
}

export class RecordingSession implements Recorder {
  readonly rest: boolean;
  buffer: Feature[] = [];
  /** "Just playing" also keeps how each hand moved, to test movement signs against. */
  private readonly tracks = new HandTracks({ historyMs: 1 });
  private readonly streams = new Map<number, MotionTake>();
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
  tick(now: number, hands: Hand[]): RecordingView {
    const ph = this.phases[this.i];
    const view = {
      step: `${this.sign.name} · step ${this.i + 1} of ${this.phases.length}`,
      title: ph.title,
      sub: ph.sub,
      canSkip: !!ph.skippable || this.phases.length > 1,
    };
    if (this.stage === "ready") {
      if (now >= this.until) {
        this.stage = "capture";
        this.start = now;
        this.until = now + ph.ms;
      }
      return { ...view, capturing: false, progress: 0, count: `Get ready… ${Math.max(1, Math.ceil((this.until - now) / 1000))}` };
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
    return { ...view, capturing: true, progress, count: `● recording · ${this.buffer.length} samples${hands.length ? "" : " · no hand in view!"}` };
  }

  result() {
    if (!this.buffer.length) return null;
    const streams = [...this.streams.values()].filter((s) => s.frames.length > 5 && s.frames[s.frames.length - 1].t - s.frames[0].t >= MIN_STREAM_MS);
    const variant: Variant = { ...this.variant, samples: [...this.variant.samples, ...this.buffer] };
    if (this.rest) variant.takes = [...(this.variant.takes ?? []), ...streams];
    const few = this.buffer.length < 15 ? " (few: was your hand in view?)" : "";
    return { variant, message: `Recorded ${this.buffer.length} samples for "${this.sign.name}"${few}.` };
  }
}
