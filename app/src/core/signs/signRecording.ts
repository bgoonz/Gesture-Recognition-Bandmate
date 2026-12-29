// Recording a new sign: do it once, and the app sees whether it holds still or moves. The rest
// of the recording then suits that kind, so the player never has to say which it is.
import type { Hand } from "./features";
import type { Instrument } from "./instruments";
import { movementSteps, MovementRecordingSession, PLAIN_TAKES } from "./motion/recording";
import { busiest, Captures, trimTake } from "./motion/takes";
import { RecordingSession, secondsLeft, unquoted, type Phase, type Recorder, type StepNeeds } from "./recording";
import type { Sign, Variant } from "./types";

const READY_MS = 3000;
const CAPTURE_MS = 2500;
/** Held shapes keep a sample about this often. */
const SAMPLE_MS = 80;
/** Fewer frames than this and the hand wasn't really in view: try again. */
const MIN_FRAMES = 15;

export class SignRecordingSession implements Recorder {
  /** Takes over once the first try has shown what kind of sign it is. */
  private rest: Recorder | null = null;
  private capture = false;
  private skipped = false;
  private start = 0;
  private until: number;
  private note = "";
  private intro = { step: "", text: "" };
  private readonly captures = new Captures();

  /** `phases`: the steps for a held shape; the first (hold it steady) is what the first try covers. */
  constructor(
    readonly sign: Sign,
    readonly variant: Variant,
    private readonly phases: Phase[],
    private readonly instrument: Instrument,
    now: number,
  ) {
    this.until = now + READY_MS;
  }

  get capturing() {
    return this.rest ? this.rest.capturing : this.capture;
  }
  /** The first try may be a move, which can't pause halfway. */
  get needs(): StepNeeds {
    return this.rest ? this.rest.needs : { start: "still", pauseAfter: null };
  }
  interrupted() {
    this.rest?.interrupted?.();
  }
  get done() {
    return this.rest ? this.rest.done : this.skipped;
  }

  next(now: number) {
    if (this.rest) this.rest.next(now);
    else this.skipped = true; // nothing to go on without the first try
  }

  tick(now: number, hands: Hand[]): ReturnType<Recorder["tick"]> {
    if (this.rest) {
      const view = this.rest.tick(now, hands);
      this.intro.step ||= view.step;
      return view.step === this.intro.step ? { ...view, sub: `${this.intro.text} ${view.sub}` } : view;
    }
    const view = {
      step: `${this.sign.name} · first try`,
      title: `Do "${this.sign.name}" once`,
      sub: "Have your hand in view first. If the sign is a shape, just hold it. If it moves, make the whole move, then hold still.",
      say: `${unquoted(`Do "${this.sign.name}" once`)}. If it's a shape, just hold it.`,
      canSkip: false,
    };
    if (!this.capture) {
      if (now >= this.until) {
        this.capture = true;
        this.start = now;
        this.until = now + CAPTURE_MS;
        this.captures.reset();
      }
      return { ...view, capturing: false, progress: 0, countdown: this.capture ? 0 : secondsLeft(this.until, now), count: `${this.note}Get ready…` };
    }
    this.captures.add(hands, now);
    const progress = Math.min(1, (now - this.start) / CAPTURE_MS);
    if (now >= this.until) this.decide(now);
    return { ...view, capturing: true, progress, countdown: 0, count: `● recording${hands.length ? "" : " · no hand in view!"}` };
  }

  private decide(now: number) {
    const c = busiest(this.captures.list());
    if (!c || c.frames.length < MIN_FRAMES) {
      this.capture = false;
      this.until = now + READY_MS;
      this.note = "Didn't see your hand, try again · ";
      return;
    }
    const take = trimTake(c);
    if (take) {
      this.intro.text = "This sign moves.";
      this.rest = new MovementRecordingSession(this.sign, this.variant, movementSteps(this.sign.name, this.instrument, { plain: PLAIN_TAKES - 1 }), now, [take]);
      return;
    }
    this.intro.text = "This sign holds still.";
    let last = -Infinity;
    const samples = c.features.map((f, i) => c.both[i] ?? f).filter((_, i) => {
      if (c.frames[i].t - last < SAMPLE_MS) return false;
      last = c.frames[i].t;
      return true;
    });
    this.rest = new RecordingSession(this.sign, this.variant, this.phases.slice(1), now, samples);
  }

  result() {
    return this.rest?.result() ?? null;
  }
}
