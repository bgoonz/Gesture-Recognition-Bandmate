// Plays the loop: layers of chords that go round together. Layers start and stop on bar lines, and
// every note goes out LOOKAHEAD_MS early with its own time, like everything else.
import type { ChordNotes, HeldChord } from "../midi/engine";
import { channelOf, NOTE_OFF, NOTE_ON, type MidiSink } from "../midi/contract";
import { BarLines, type BarSource } from "../scheduler/barLines";
import { LOOKAHEAD_MS } from "../scheduler/scheduler";
import type { LoopLayer, LoopStep, Phrase } from "./phrase";

const ROLES = ["pad", "keys", "bass"] as const;
const SILENT: ChordNotes = { pad: [], keys: [], bass: [] };
const VELOCITY = 90;

interface Voice {
  held: ChordNotes;
  /** What it plays now. */
  step: LoopStep | null;
  /** When its latest notes sound: they can't be ended before that. */
  lastAt: number;
}

export class Looper {
  private want: readonly LoopLayer[] = [];
  /** Where a layer that waits for more than the next bar line starts, in beats. */
  private readonly startsAt = new Map<string, number>();
  private readonly voices = new Map<string, Voice>();
  private queue: { beat: number; id: string; step: LoopStep }[] = [];
  /** The last bar line: its beat, and how many bars the loop has gone since it began. */
  private line: { beat: number; bar: number } | null = null;
  private epoch = -1;
  private readonly lines: BarLines;

  constructor(
    private readonly o: BarSource & {
      out: MidiSink;
      /** The notes of a step, in the current key. */
      notes: (step: LoopStep) => ChordNotes;
      /** A new phrase is about to start at `at`: its final form, now that all of it was played. */
      landing?: (layer: LoopLayer, at: number) => Phrase | null;
      onChange?: () => void;
    },
  ) {
    this.lines = new BarLines(o);
  }

  private get now() {
    return this.o.now?.() ?? performance.now();
  }

  /** The layers that play, or will from the next bar. The first one sets the length. */
  get layers(): readonly LoopLayer[] {
    return this.want;
  }

  get pending(): "starts" | "changes" | "stops" | null {
    const same = this.want.length === this.voices.size && this.want.every((l) => this.voices.has(l.id));
    if (same) return null;
    return !this.voices.size ? "starts" : this.want.length ? "changes" : "stops";
  }

  /** Every note its layers hold now. */
  get held(): ChordNotes {
    const voices = [...this.voices.values()];
    const all = (role: (typeof ROLES)[number]) => voices.flatMap((v) => v.held[role]);
    return { pad: all("pad"), keys: all("keys"), bass: all("bass") };
  }

  /** The loop a new layer goes round with, or null when none is playing. */
  get base(): { bars: number; origin: number } | null {
    const first = this.want.find((l) => this.voices.has(l.id));
    return first && this.line ? { bars: first.bars, origin: this.line.beat - this.line.bar * this.o.bars.beatsPerBar } : null;
  }

  /** The chord the first layer that isn't silent plays now: what the bass and the arpeggio follow. */
  get step(): (LoopStep & { chord: HeldChord }) | null {
    for (const { id } of this.want) {
      const step = this.voices.get(id)?.step;
      if (step?.chord) return step as LoopStep & { chord: HeldChord };
    }
    return null;
  }

  /** The bar of the loop that `pos` (in beats) is in, or -1. */
  barAt(pos: number): number {
    const { base } = this;
    return base ? ((Math.floor((pos - base.origin) / this.o.bars.beatsPerBar + 1e-6) % base.bars) + base.bars) % base.bars : -1;
  }

  /** Play these layers and no others from the next bar. The ones already playing carry on. */
  set(layers: readonly LoopLayer[]) {
    if (!this.voices.size && !this.want.length) this.lines.reset();
    this.want = layers;
    for (const id of this.startsAt.keys()) if (!layers.some((l) => l.id === id)) this.startsAt.delete(id);
    this.o.onChange?.();
  }

  /** Add a layer that starts at the bar line at `beat`. */
  add(layer: LoopLayer, beat: number) {
    this.startsAt.set(layer.id, beat);
    this.set([...this.want, layer]);
  }

  /** It has been added, but isn't playing yet. */
  get waiting(): boolean {
    return this.startsAt.size > 0;
  }

  /** Stop at a time already worked out, or now. */
  stop(at?: number) {
    this.voices.forEach((v) => this.release(v, at ?? this.now));
    this.voices.clear();
    this.startsAt.clear();
    this.queue = [];
    this.want = [];
    this.line = null;
    this.o.onChange?.();
  }

  /** Something else silenced every note: come in again on the next bar. */
  resync() {
    this.voices.clear();
    this.queue = [];
  }

  tick() {
    const { clock } = this.o;
    if (!clock.running) return;
    if (clock.epoch !== this.epoch) {
      this.epoch = clock.epoch;
      this.queue = []; // beats of the old timeline
      this.startsAt.clear();
    }
    if (!this.want.length && !this.voices.size) return;
    for (let at = this.lines.next(); at !== null; at = this.lines.next()) this.onBar(at);
    const horizon = this.now + LOOKAHEAD_MS;
    const due = this.queue.filter((q) => clock.timeAt(q.beat) <= horizon);
    if (!due.length) return;
    this.queue = this.queue.filter((q) => !due.includes(q));
    due.sort((a, b) => a.beat - b.beat).forEach(({ id, step, beat }) => {
      const voice = this.voices.get(id);
      if (voice) this.play(voice, step, clock.timeAt(beat));
    });
    this.o.onChange?.();
  }

  private onBar(at: number) {
    const beat = Math.round(this.o.clock.position(at) * 4) / 4;
    const changing = !!this.pending;
    let startBar = 0;
    for (const [id, from] of [...this.startsAt]) {
      if (beat < from - 0.01) continue;
      this.startsAt.delete(id);
      const layer = this.want.find((l) => l.id === id)!;
      const phrase = this.o.landing?.(layer, at);
      if (!phrase) continue;
      startBar = phrase.startBar;
      this.want = this.want.map((l) => (l === layer ? { id, bars: phrase.bars, steps: phrase.steps } : l));
    }
    const playing = this.want.filter((l) => !this.startsAt.has(l.id));
    const carriesOn = this.line && playing.some((l) => this.voices.has(l.id));
    for (const [id, voice] of this.voices) {
      if (playing.some((l) => l.id === id)) continue;
      this.release(voice, at);
      this.voices.delete(id);
    }
    this.queue = this.queue.filter((q) => this.voices.has(q.id));
    this.line = playing.length ? { beat, bar: carriesOn ? this.line!.bar + 1 : startBar } : null;
    for (const layer of playing) {
      const bar = this.line!.bar % layer.bars;
      if (!this.voices.has(layer.id)) {
        const voice: Voice = { held: SILENT, step: null, lastAt: at };
        this.voices.set(layer.id, voice);
        // It comes in partway: with the chord that sounds there.
        const before = layer.steps.filter((s) => s.bar < bar).at(-1) ?? layer.steps.at(-1);
        if (before && !layer.steps.some((s) => s.bar === bar && s.beat === 0)) this.play(voice, before, at);
      }
      for (const step of layer.steps) if (step.bar === bar && step.beat < this.o.bars.beatsPerBar) this.queue.push({ beat: beat + step.beat, id: layer.id, step });
    }
    if (changing) this.o.onChange?.();
  }

  private play(voice: Voice, step: LoopStep, at: number) {
    const notes = step.chord ? this.o.notes(step) : SILENT;
    const old = voice.held;
    // Notes in both chords ring on, as when it was played; the same chord again is struck again.
    const again = ROLES.every((r) => notes[r].length === old[r].length && notes[r].every((n) => old[r].includes(n)));
    for (const role of ROLES) {
      const ch = channelOf(role);
      const off = (list: number[]) => list.forEach((n) => this.o.out.send([NOTE_OFF | ch, n, 0], at));
      if (again) off(old[role]);
      notes[role].filter((n) => again || !old[role].includes(n)).forEach((n) => this.o.out.send([NOTE_ON | ch, n, VELOCITY], at));
      if (!again) off(old[role].filter((n) => !notes[role].includes(n)));
    }
    Object.assign(voice, { held: notes, step, lastAt: at });
  }

  private release(voice: Voice, at: number) {
    for (const role of ROLES) voice.held[role].forEach((n) => this.o.out.send([NOTE_OFF | channelOf(role), n, 0], Math.max(at, voice.lastAt)));
    Object.assign(voice, { held: SILENT, step: null });
  }
}
