// Guided recording of a movement, one take at a time: "Get ready… Go!", then the app keeps
// the part where the hand moved. Then a few takes with a stick, then a few thrown in while
// drumming, which is how the movement will really look.
import type { Hand } from "../features";
import type { Recorder, RecordingView } from "../recording";
import type { Sign, Variant } from "../types";
import { bestSegment, limitForTakes } from "./classifier";
import { shapeOf, type MotionTake } from "./frames";
import { busiest, trimTake, type Capture } from "./takes";
import { HandTracks } from "./tracks";

type Kind = "plain" | "stick" | "groove";

interface Step {
  kind: Kind;
  title: string;
  sub: string;
  ready: number;
  ms: number;
}

export const PLAIN_TAKES = 5;
export const STICK_TAKES = 3;
export const GROOVE_TAKES = 4;

export function movementSteps(name: string, { plain = PLAIN_TAKES, stick = STICK_TAKES, groove = GROOVE_TAKES } = {}): Step[] {
  const steps: Step[] = [];
  for (let i = 0; i < plain; i++) steps.push({ kind: "plain", title: `Do "${name}" once`, sub: "The whole movement, the way you'll do it on stage. Then hold still.", ready: i ? 1500 : 3000, ms: 2500 });
  for (let i = 0; i < stick; i++) steps.push({ kind: "stick", title: `Do "${name}" with a stick in your hand`, sub: "If you'll do it holding a stick. Otherwise press Skip.", ready: i ? 1500 : 3000, ms: 2500 });
  for (let i = 0; i < groove; i++) steps.push({ kind: "groove", title: `Keep playing, and do "${name}" now`, sub: "Play a groove. When this says now, throw the movement in, then carry on playing.", ready: i ? 2500 : 4000, ms: 3000 });
  return steps;
}

/** Groove takes are kept only if this close to the takes so far (times their own limit). */
const GROOVE_SLACK = 1.6;

export class MovementRecordingSession implements Recorder {
  readonly takes: MotionTake[] = [];
  done = false;
  private i = 0;
  private stage: "ready" | "capture" = "ready";
  private until: number;
  private start = 0;
  private readonly tracks = new HandTracks({ historyMs: 1 });
  private captures = new Map<number, Capture>();
  /** What happened to the last take, shown until the next one starts. */
  private note = "";

  constructor(
    readonly sign: Sign,
    readonly variant: Variant,
    readonly steps: Step[],
    now: number,
  ) {
    this.until = now + steps[0].ready;
  }

  get capturing() {
    return this.stage === "capture";
  }

  /** Skip: a stick or groove take skips the rest of its group; a plain take skips just itself. */
  next(now: number) {
    const kind = this.steps[this.i]?.kind;
    this.i++;
    if (kind !== "plain") while (this.i < this.steps.length && this.steps[this.i].kind === kind) this.i++;
    this.begin(now);
  }

  private begin(now: number) {
    if (this.i >= this.steps.length) {
      this.done = true;
      return;
    }
    this.stage = "ready";
    this.until = now + this.steps[this.i].ready;
  }

  tick(now: number, hands: Hand[]): RecordingView {
    const st = this.steps[this.i];
    const plainCount = this.steps.filter((s) => s.kind === "plain").length;
    const view = {
      step: `${this.sign.name} · take ${this.i + 1} of ${this.steps.length}`,
      title: st.title,
      sub: st.sub,
      canSkip: true,
    };
    if (this.stage === "ready") {
      if (now >= this.until) {
        this.stage = "capture";
        this.start = now;
        this.until = now + st.ms;
        this.tracks.reset();
        this.captures.clear();
      }
      const n = Math.max(1, Math.ceil((this.until - now) / 1000));
      return { ...view, title: st.kind === "groove" ? `Keep playing… ${n}` : view.title, capturing: false, progress: 0, count: `${this.note ? `${this.note} · ` : ""}Get ready… ${n}` };
    }
    this.tracks.update(hands, now).forEach((t, k) => {
      let c = this.captures.get(t.id);
      if (!c) this.captures.set(t.id, (c = { hand: t.hand, frames: [], features: [] }));
      c.frames.push(t.frames[t.frames.length - 1]);
      c.features.push(hands[k].feature);
      c.hand = t.hand;
    });
    if (now >= this.until) {
      this.keep(st.kind, plainCount);
      this.i++;
      this.begin(now);
    }
    const progress = Math.min(1, (now - this.start) / st.ms);
    return { ...view, title: st.kind === "groove" ? `Now! "${this.sign.name}"` : view.title, capturing: true, progress, count: `● ${this.takes.length} take${this.takes.length === 1 ? "" : "s"} kept${hands.length ? "" : " · no hand in view!"}` };
  }

  private keep(kind: Kind, plainCount: number) {
    const captures = [...this.captures.values()];
    if (kind !== "groove") {
      const c = busiest(captures);
      const t = c && trimTake(c);
      if (t) this.takes.push(t);
      this.note = t ? "Got it" : "Didn't see a movement, that take wasn't kept";
      return;
    }
    // In the groove: find the stretch that best matches the takes so far, on any hand.
    const base = [...(this.variant.takes ?? []), ...this.takes].slice(0, plainCount + STICK_TAKES);
    if (!base.length) {
      this.note = "Do a few plain takes first";
      return;
    }
    const templates = base.map((t) => ({ sign: this.sign, variant: 0, shape: shapeOf(t.frames, t.hand) }));
    const limit = limitForTakes(base) * GROOVE_SLACK;
    let best: { c: Capture; from: number; to: number; distance: number } | null = null;
    for (const c of captures) {
      const s = bestSegment(c.frames, c.hand, templates);
      if (s && (!best || s.distance < best.distance)) best = { c, ...s };
    }
    if (best && best.distance <= limit) {
      this.takes.push({ hand: best.c.hand, frames: best.c.frames.slice(best.from, best.to), start: best.c.features[best.from] });
      this.note = "Got it";
    } else this.note = "Couldn't pick it out of the drumming, that take wasn't kept";
  }

  result() {
    if (!this.takes.length) return null;
    const variant: Variant = { ...this.variant, samples: [], takes: [...(this.variant.takes ?? []), ...this.takes] };
    return { variant, message: `Kept ${this.takes.length} take${this.takes.length === 1 ? "" : "s"} of "${this.sign.name}".` };
  }
}
