// Guided recording of a sign that moves, one take at a time: "Get ready… Go!", then the app
// keeps the part where the hand moved. Then a few takes with the instrument in hand, then a
// few thrown in while playing, which is how it will really look (neither without an instrument). Modifiers are recorded the same way, but
// end with leaving the sign, which must not set them off.
import type { Hand } from "../features";
import { INSTRUMENT_WORDS, type Instrument } from "../instruments";
import { secondsLeft, unquoted, type Recorder, type StepNeeds } from "../recording";
import type { Modifier, Sign, Variant } from "../types";
import { bestSegment, limitForTakes } from "./classifier";
import { shapeOf, type MotionTake } from "./frames";
import { busiest, Captures, takeFrom, trimTake, type Capture } from "./takes";

type Kind = "plain" | "instrument" | "groove" | "leave";

interface Step {
  kind: Kind;
  title: string;
  sub: string;
  ready: number;
  ms: number;
}

export const PLAIN_TAKES = 5;
export const INSTRUMENT_TAKES = 3;
export const GROOVE_TAKES = 4;

export function movementSteps(name: string, instrument: Instrument, { plain = PLAIN_TAKES, inHandTakes = INSTRUMENT_TAKES, groove = GROOVE_TAKES } = {}): Step[] {
  const { inHand } = INSTRUMENT_WORDS[instrument];
  const steps: Step[] = [];
  for (let i = 0; i < plain; i++) steps.push({ kind: "plain", title: `Do "${name}" once`, sub: "The whole move, the way you'll do it on stage. Then hold still.", ready: i ? 1500 : 3000, ms: 2500 });
  if (inHand) for (let i = 0; i < inHandTakes; i++) steps.push({ kind: "instrument", title: `Do "${name}" ${inHand}`, sub: "If you'll do it like that while playing. Otherwise press Skip.", ready: i ? 1500 : 3000, ms: 2500 });
  if (inHand) for (let i = 0; i < groove; i++) steps.push({ kind: "groove", title: `Keep playing, and do "${name}" now`, sub: "Play a groove, or tap one with your hands. When this says now, throw it in, then carry on playing.", ready: i ? 2500 : 4000, ms: 3000 });
  return steps;
}

const LEAVE_TAKES = 3;

/** What to do for each take of a modifier. `from`: the sign it starts on; `moves`: that sign moves itself. */
export function modifierSteps(from: string, moves: boolean, instrument: Instrument, { plain = PLAIN_TAKES, inHandTakes = INSTRUMENT_TAKES, leave = LEAVE_TAKES } = {}): Step[] {
  const { inHand } = INSTRUMENT_WORDS[instrument];
  const begin = moves ? `Hold your hand where "${from}" ends` : `Hold "${from}"`;
  const steps: Step[] = [];
  for (let i = 0; i < plain; i++) steps.push({ kind: "plain", title: `${begin}, then add the move`, sub: "Show it now. When this turns red, wait a moment, make the move, then hold still.", ready: i ? 2000 : 4000, ms: 2500 });
  if (inHand) for (let i = 0; i < inHandTakes; i++) steps.push({ kind: "instrument", title: `${begin}, then add the move, ${inHand}`, sub: "If you'll do it like that while playing. Otherwise press Skip.", ready: i ? 2000 : 3000, ms: 2500 });
  for (let i = 0; i < leave; i++) steps.push({ kind: "leave", title: `${begin}, then drop your hand${inHand ? " or go back to playing" : ""}`, sub: "No extra move this time. This teaches the app what isn't the modifier.", ready: i ? 2000 : 4000, ms: 2500 });
  return steps;
}

/** Groove takes are kept only if this close to the takes so far (times their own limit). */
const GROOVE_SLACK = 1.6;

export class MovementRecordingSession implements Recorder {
  readonly takes: MotionTake[] = [];
  /** Leaving the sign the ordinary way (modifiers only). */
  readonly leaving: MotionTake[] = [];
  done = false;
  private i = 0;
  private stage: "ready" | "capture" = "ready";
  private until: number;
  private start = 0;
  private readonly captures = new Captures();
  /** What happened to the last take, shown until the next one starts. */
  private note = "";

  constructor(
    readonly sign: Sign,
    readonly variant: Variant,
    readonly steps: Step[],
    now: number,
    /** Takes already recorded in the same go. */
    first: MotionTake[] = [],
  ) {
    this.until = now + steps[0].ready;
    this.takes.push(...first);
  }

  get capturing() {
    return this.stage === "capture";
  }
  get needs(): StepNeeds {
    return { start: this.steps[this.i]?.kind === "groove" ? "now" : "hand", pauseAfter: null };
  }

  /** Skip: an instrument or groove take skips the rest of its group; a plain take skips just itself. */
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

  tick(now: number, hands: Hand[]) {
    const st = this.steps[this.i];
    const plainCount = this.steps.filter((s) => s.kind === "plain").length;
    const view = {
      step: `${this.sign.name} · take ${this.i + 1} of ${this.steps.length}`,
      title: st.title,
      sub: st.sub,
      say: this.spoken(st),
      canSkip: true,
    };
    if (this.stage === "ready") {
      if (now >= this.until) {
        this.stage = "capture";
        this.start = now;
        this.until = now + st.ms;
        this.captures.reset();
      }
      const countdown = this.capturing ? 0 : secondsLeft(this.until, now);
      return { ...view, title: st.kind === "groove" ? "Keep playing…" : view.title, capturing: false, progress: 0, countdown, count: `${this.note ? `${this.note} · ` : ""}Get ready…` };
    }
    this.captures.add(hands, now);
    if (now >= this.until) {
      this.keep(st.kind, plainCount);
      this.i++;
      this.begin(now);
    }
    const progress = Math.min(1, (now - this.start) / st.ms);
    return { ...view, title: st.kind === "groove" ? `Now! "${this.sign.name}"` : view.title, capturing: true, progress, countdown: 0, count: `● ${this.takes.length} take${this.takes.length === 1 ? "" : "s"} kept${hands.length ? "" : " · no hand in view!"}` };
  }

  /** The first take of a kind is explained; for the rest, the beeps are enough. */
  private spoken({ kind, title }: Step) {
    if (kind === "groove") return this.capturing ? "Now!" : `Keep playing, and do ${this.sign.name} when I say now`;
    return this.steps[this.i - 1]?.kind === kind ? "Again" : unquoted(title);
  }

  private keep(kind: Kind, plainCount: number) {
    const captures = this.captures.list();
    if (kind === "leave") {
      const kept = captures.filter((c) => c.frames.length > 5).map(({ hand, frames }) => ({ hand, frames }));
      this.leaving.push(...kept);
      this.note = kept.length ? "Got it" : "Didn't see your hand, that one wasn't kept";
      return;
    }
    if (kind !== "groove") {
      const c = busiest(captures);
      const t = c && trimTake(c);
      if (t) this.takes.push(t);
      this.note = t ? "Got it" : "Didn't see a move, that take wasn't kept";
      return;
    }
    // In the groove: find the stretch that best matches the takes so far, on any hand.
    const base = [...(this.variant.takes ?? []), ...this.takes].slice(0, plainCount + INSTRUMENT_TAKES);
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
      this.takes.push(takeFrom(best.c, best.from, best.to));
      this.note = "Got it";
    } else this.note = "Couldn't pick it out of your playing, that take wasn't kept";
  }

  result() {
    if (!this.takes.length) return null;
    const variant: Variant = { ...this.variant, samples: [], takes: [...(this.variant.takes ?? []), ...this.takes] };
    return { variant, message: `Kept ${this.takes.length} take${this.takes.length === 1 ? "" : "s"} of "${this.sign.name}".` };
  }
}

/** Records a modifier of a sign: the takes and the ways of leaving the sign are added to what it had. */
export class ModifierRecordingSession implements Recorder {
  private readonly moves: MovementRecordingSession;

  constructor(
    readonly sign: Sign,
    readonly modifier: Modifier,
    steps: Step[],
    now: number,
  ) {
    this.moves = new MovementRecordingSession(sign, { id: modifier.id, samples: [], takes: modifier.takes }, steps, now);
  }

  get done() {
    return this.moves.done;
  }
  get capturing() {
    return this.moves.capturing;
  }
  get needs() {
    return this.moves.needs;
  }
  next(now: number) {
    this.moves.next(now);
  }
  tick(now: number, hands: Hand[]) {
    return this.moves.tick(now, hands);
  }

  result() {
    const { takes, leaving } = this.moves;
    if (!takes.length && !leaving.length) return null;
    const modifier: Modifier = { ...this.modifier, takes: [...this.modifier.takes, ...takes], leaving: [...this.modifier.leaving, ...leaving] };
    return { modifier, message: `Kept ${takes.length} take${takes.length === 1 ? "" : "s"} of the modifier on "${this.sign.name}".` };
  }
}
