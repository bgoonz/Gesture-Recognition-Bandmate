// Recording hands for a test: the app calls out a sign, the player makes it, again and again,
// with a stretch of ordinary playing first. The prompts are the labels, so nobody has to mark
// anything afterwards.
import type { Hand } from "../signs/features";
import { secondsLeft, unquoted, type Recorder } from "../signs/recording";
import type { Sign } from "../signs/types";
import { packHands, restOf, type Cue, type HandsFile, type HandsFrame, type ReadingSettings, type Span } from "./handsFile";

export interface TestPlan {
  /** Names of the signs to call out: taught ones, or new ones to try. */
  names: string[];
  /** Those of them that haven't been taught: the first half of their times is made slowly, to learn from. */
  untaught?: string[];
  /** Times each. */
  times: number;
  playingSeconds: number;
}

const READY_MS = 4000;
const CUE_MS = 2500;
const RELAX_MS = 2000;

interface Step {
  kind: "ready" | "playing" | "cue" | "relax";
  ms: number;
  /** The sign it is about; steps with the same name are skipped together. */
  name: string;
  nth: number;
  plain?: boolean;
}

const planSteps = ({ names, untaught = [], times, playingSeconds }: TestPlan): Step[] => [
  ...(playingSeconds ? [{ kind: "ready", ms: READY_MS, name: "", nth: 0 }, { kind: "playing", ms: playingSeconds * 1000, name: "", nth: 0 }] as Step[] : []),
  ...names.flatMap((name): Step[] => [
    { kind: "ready", ms: READY_MS, name, nth: 0, plain: untaught.includes(name) },
    ...Array.from({ length: times }, (_, i): Step[] => {
      const plain = untaught.includes(name) && i < Math.floor(times / 2);
      return [{ kind: "cue", ms: CUE_MS, name, nth: i + 1, plain }, { kind: "relax", ms: RELAX_MS, name, nth: i + 1, plain: plain && i + 1 < Math.floor(times / 2) }];
    }).flat(),
  ]),
];

/** How long a test takes, in seconds. */
export const testSeconds = (plan: TestPlan) => planSteps(plan).reduce((s, x) => s + x.ms, 0) / 1000;

export class HandsTestSession implements Recorder {
  /** The "just playing" sign: for it, the app passes on every hand in view. */
  readonly sign: Sign;
  readonly capturing = true;
  /** It keeps its own time: hands out of view are part of what is tested. */
  readonly needs = { start: "now", pauseAfter: null } as const;
  done = false;
  private readonly steps: Step[];
  private i = 0;
  private since: number;
  private readonly frames: HandsFrame[] = [];
  private readonly cues: Cue[] = [];
  private readonly playing: Span[] = [];

  constructor(
    private readonly plan: TestPlan,
    private readonly o: { signs: Sign[]; settings: ReadingSettings; camera: HandsFile["camera"]; recordedAt: string },
    private readonly start: number,
  ) {
    this.sign = restOf(o.signs);
    this.steps = planSteps(plan);
    this.since = start;
    this.done = !this.steps.length;
  }

  /** Skip the rest of this sign, or of the playing. */
  next(now: number) {
    const { name } = this.steps[this.i];
    this.close(now, true);
    while (this.i < this.steps.length && this.steps[this.i].name === name) this.i++;
    this.since = now;
    this.done = this.i >= this.steps.length;
  }

  /** Note down what the step that ends at `now` was. A sign's cue that was cut short doesn't count. */
  private close(now: number, early = false) {
    const { kind, name, plain } = this.steps[this.i];
    const span = { from: Math.round(this.since - this.start), to: Math.round(now - this.start) };
    if (kind === "cue" && !early) this.cues.push({ name, ...span, ...(plain && { plain }) });
    if (kind === "playing") this.playing.push(span);
  }

  tick(now: number, hands: Hand[]) {
    this.frames.push(packHands(now - this.start, hands));
    while (!this.done && now - this.since >= this.steps[this.i].ms) {
      const end = this.since + this.steps[this.i].ms;
      this.close(end);
      this.since = end;
      this.done = ++this.i >= this.steps.length;
    }
    const step = this.steps[Math.min(this.i, this.steps.length - 1)];
    const { times } = this.plan;
    const left = secondsLeft(this.since + step.ms, now);
    const unseen = hands.length ? "" : " · no hand in view!";
    const base = { canSkip: true, say: "", countdown: 0, capturing: step.kind === "cue", progress: Math.min(1, Math.max(0, (now - this.since) / step.ms)) };
    switch (step.kind) {
      case "ready":
        return { ...base, say: step.name ? unquoted(`Next: ${step.name}`) : "Next: just play", countdown: left, step: "Get ready", title: step.name ? `Next: "${step.name}"` : "Next: just play", sub: step.plain ? "The first few are to learn it. Hold your hand still, make it once when called, and hold still again." : step.name ? "Make it once each time the screen calls it. In between, go back to playing." : "Play or move your hands as you normally do. Don't make any signs.", count: `Get ready…${unseen}` };
      case "playing":
        return { ...base, step: "Just play", title: "Just play", sub: "Anything but your signs: grooves, fills, reaching, resting.", count: `${left} seconds left${unseen}` };
      case "cue":
        return { ...base, say: unquoted(step.name), step: `${step.nth} of ${times}`, title: `NOW: ${step.name}`, sub: step.plain ? "Once, then hold still." : "Once.", count: `● recording${unseen}` };
      case "relax":
        return { ...base, step: `${step.nth} of ${times}`, title: step.plain ? "Get ready to do it again" : "Back to playing", sub: `"${step.name}" again in a moment.`, count: unseen };
    }
  }

  result() {
    if (!this.cues.length && !this.playing.length) return null;
    const { signs, settings, camera, recordedAt } = this.o;
    const file: HandsFile = { kind: "bandmate-hands", version: 1, recordedAt, camera, settings, signs, cues: this.cues, playing: this.playing, frames: this.frames };
    return { hands: file, message: `Recorded ${this.cues.length} signs and ${Math.round(this.playing.reduce((s, p) => s + p.to - p.from, 0) / 1000)} seconds of playing for a test.` };
  }
}
