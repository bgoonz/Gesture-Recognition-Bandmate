// Guided recording: prompts walk through phases (steady, tilt, raise/lower, with a stick).
// Each phase has a "get ready" countdown, then captures. Samples are kept only at the end.
import { isContinuous } from "../intents/intents";
import type { Hand } from "./features";
import { REST_ID, type Feature, type Sign, type Variant } from "./types";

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

export function phasesFor(sign: Sign, knobs: { height?: string; tilt?: string } = {}): Phase[] {
  if (sign.id === REST_ID) {
    return [{ title: "Play normally", sub: "Drum, rest your hands, reach for the cymbals, hold your sticks. Don't make any of your signs.", ms: 30000, ready: 4000 }];
  }
  const phases: Phase[] = [{ title: `Hold "${sign.name}" steady`, sub: "Keep it in view, the way you'd show it while playing.", ms: 3000, ready: 3000 }];
  if (isContinuous(sign.intent)) {
    phases.push({ title: "Now tilt it left and right", sub: `Slowly rock your hand like a dial.${knobs.tilt ? ` (Tilt will control ${knobs.tilt.toLowerCase()}.)` : ""}`, ms: 4000 });
    phases.push({ title: "Now raise and lower it", sub: `Move it slowly up and down.${knobs.height ? ` (Height will control ${knobs.height.toLowerCase()}.)` : ""}`, ms: 4000 });
  } else {
    phases.push({ title: "Now tilt it and move it around a little", sub: "Small changes, so it's recognized even when it's not perfect.", ms: 4000 });
  }
  phases.push({ title: "Now hold it with a stick in your hand", sub: "If you'll show it while holding a stick. Otherwise press Skip.", ms: 4000, skippable: true });
  return phases;
}

export class RecordingSession {
  readonly rest: boolean;
  buffer: Feature[] = [];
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
  ) {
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

  /** Advance with this frame's hands. Signs capture the highest hand; "just playing" captures every hand. */
  tick(now: number, hands: Hand[]): RecordingView {
    const ph = this.phases[this.i];
    const view = {
      step: `${this.rest ? "Just playing" : this.sign.name} · step ${this.i + 1} of ${this.phases.length}`,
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
    if (hands.length && now - this.lastAt > 80) {
      if (this.rest) hands.forEach((h) => this.buffer.push(h.feature));
      else this.buffer.push(hands.reduce((a, b) => (b.pose.height > a.pose.height ? b : a)).feature);
      this.lastAt = now;
    }
    const progress = Math.min(1, (now - this.start) / ph.ms);
    if (now >= this.until) this.next(now);
    return { ...view, capturing: true, progress, count: `● recording · ${this.buffer.length} samples${hands.length ? "" : " · no hand in view!"}` };
  }
}
