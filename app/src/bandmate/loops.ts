// "Loop that": remembers the chords played by hand, and turns them into layers of the loop.
import { barCount } from "../core/intents/intents";
import { Looper } from "../core/looper/looper";
import { takePhrase, type LoopLayer, type Phrase, type Played, type Taking } from "../core/looper/phrase";
import type { MidiSink } from "../core/midi/contract";
import type { HeldChord } from "../core/midi/engine";
import type { PlayingChord } from "../core/rhythm/player";
import { LOOKAHEAD_MS } from "../core/scheduler/scheduler";
import { newId } from "../core/signs/types";
import type { Bandmate } from "./Bandmate";

const MAX_LAYERS = 8;
/** Chords move to the nearest half beat: a hand sign is never exactly on time. */
const GRID = 2;
/** More than can be played in the longest loop. */
const REMEMBERED = 400;

export class Loops {
  readonly player: Looper;
  private history: Played[] = [];
  /** What was played before this beat is in the loop already, or was stopped for good. */
  private since = -Infinity;
  /** The timeline the history belongs to. */
  private timeline = "";
  private taking: Omit<Taking, "since"> | null = null;

  constructor(
    private readonly app: Bandmate,
    out: MidiSink,
  ) {
    this.player = new Looper({
      clock: app.clock,
      bars: app.bars,
      out,
      notes: ({ chord, voicing }) => app.engine.notesAgain(chord!, voicing),
      landing: (layer, at) => this.landing(layer, at),
      onChange: () => app.renderNow(),
    });
  }

  get layers() {
    return this.player.layers;
  }

  /** "your loop (4 bars, 2 layers)" */
  describe(): string {
    const [first, ...more] = this.layers;
    return first ? `your loop (${barCount(first.bars)}${more.length ? `, ${more.length + 1} layers` : ""})` : "";
  }

  /** The chord the loop plays now, for the bass and the arpeggio. */
  chord(): (PlayingChord & { name: string; numeral: string }) | null {
    const { step } = this.player;
    if (!step) return null;
    const { engine } = this.app;
    const chord = engine.heldChord(step.chord);
    return { name: chord.name, numeral: chord.numeral, rootPc: chord.rootPc, voicing: engine.notesAgain(step.chord, step.voicing).pad, scale: (n) => engine.scaleOf(step.chord, chord, n) };
  }

  /** Something was played (null: it ended). */
  heard(chord: HeldChord | null, voicing: number[], at = performance.now()) {
    const { clock } = this.app;
    if (!clock.running) return;
    this.sameTimeline();
    this.history = [...this.history, { pos: this.onGrid(clock.position(at)), chord, voicing }].slice(-REMEMBERED);
  }

  private onGrid(pos: number): number {
    const line = this.nextBar(pos) - this.app.bars.beatsPerBar;
    return line + Math.round((pos - line) * GRID) / GRID;
  }

  private nextBar = (pos: number) => this.app.bars.nextBar(pos, this.app.clock.epoch);

  /** After a new time signature, or a jump of the clock, earlier positions mean nothing. */
  private sameTimeline() {
    const now = `${this.app.clock.epoch} ${this.app.bars.beatsPerBar}`;
    if (now === this.timeline) return;
    Object.assign(this, { timeline: now, history: [], since: -Infinity, taking: null });
  }

  /** Repeat what was just played from the next bar, or add it to the loop. Returns what to tell the player. */
  loopThat(bars?: number): string {
    const { app, player } = this;
    if (!app.clock.running) return "press “Start camera + sound” first";
    if (player.waiting) return "that is about to loop already";
    if (this.layers.length >= MAX_LAYERS) return `${MAX_LAYERS} layers is the most`;
    this.sameTimeline();

    const { beatsPerBar } = app.bars;
    // A bar line closer than this has been handed out already.
    let end = this.nextBar(app.clock.position(performance.now() + LOOKAHEAD_MS + 10));
    const heard = [...this.history];
    const waiting = app.engine.waitingChord;
    if (waiting && app.quantize === "bar") {
      // The last chord was signed, but waits for its bar: that bar is part of the phrase.
      const lands = this.nextBar(app.clock.position());
      heard.push({ pos: lands, chord: waiting, voicing: [] });
      end = Math.max(end, lands + beatsPerBar);
    }
    const taking = { end, beatsPerBar, bars, base: player.base };
    const phrase = takePhrase(heard, { ...taking, since: this.since });
    if (!phrase) return this.nothing();
    const adding = this.layers.length > 0;
    this.taking = taking;
    player.add({ id: newId("loop"), bars: phrase.bars, steps: phrase.steps }, end);
    return adding ? `added to the loop: ${this.layers.length} layers from the next bar` : `looping ${barCount(phrase.bars)} from the next bar`;
  }

  private nothing(): string {
    if (this.layers.length) return "nothing new to add: play some chords over the loop first";
    return this.app.progression.current ? "those chords repeat by themselves already" : "nothing to loop yet: play some chords first";
  }

  /** The phrase is complete: hand it over, and let go of the chord that is still held. */
  private landing(layer: LoopLayer, at: number): Phrase | null {
    const { taking } = this;
    this.taking = null;
    if (!taking) return null;
    const phrase = takePhrase(this.history, { ...taking, since: this.since });
    this.since = taking.end;
    const { engine } = this.app;
    const last = this.history.at(-1);
    if (last?.chord && last.pos < taking.end) engine.playChordAt(null, at);
    return phrase ?? { ...layer, startBar: 0 };
  }

  lessLayers(): string {
    const { layers } = this;
    if (!layers.length) return "no loop is playing";
    this.player.set(layers.slice(0, -1));
    return layers.length === 1 ? "the loop stops at the next bar" : `took off the last layer: ${layers.length - 1} left`;
  }

  /** Play these layers instead, from the next bar. */
  play(layers: readonly LoopLayer[]) {
    this.player.set(layers);
  }

  /** Everything was stopped for good: what was played before isn't part of a next phrase. */
  forget() {
    this.player.stop();
    this.history = [];
  }
}
