// Rhythm patterns a sign can start. Each loops in 16th-note steps on its own channel of the
// contract (5 bass groove, 6 riff/arp, 10 percussion). Bass and arp follow the current chord.
// Patterns start and stop on the next bar, timed from the clock (the DAW's or the app's);
// the scheduler calls tick() and every note goes out LOOKAHEAD_MS early with its own timestamp.
import type { Clock } from "../clock/clock";
import { channelOf, NOTE_OFF, NOTE_ON, type MidiSink, type Role } from "../midi/contract";
import { PATTERN_IDS, PATTERN_LABELS, PATTERN_LAYER, type PatternId } from "../intents/intents";
import { BarGrid, METER_BEATS, swingDelay, type Meter } from "../music/meter";
import type { PlayingLayer } from "../music/partLights";
import type { Levels } from "../music/playing";
import { bassNote } from "../music/theory";
import { DRUM_SOUNDS } from "../strudel/drums";
import { inMeter, PART_ROLE, partEvents, upgradePart, type Part, type PartKind } from "./part";
import { LOOKAHEAD_MS } from "../scheduler/scheduler";

/** A note the page was too busy to send in time still plays if it is no later than this; after that it is left out. */
const LATE_MS = 40;
/** A change this few 16ths away is as good as made: "right away" lands on the next 16th, which is nothing to wait for. */
const SOON_STEPS = 2;

export interface Step {
  s: number; // 16th step in the bar (0..15 in 4/4, 0..11 in 3/4 and 6/8, 0..9 in 5/8)
  v: number; // velocity
  len?: number; // in steps
  n?: number; // fixed note (percussion: General MIDI drum note)
  o?: number; // bass: semitones above the chord root
  tone?: number; // arp: index into the chord voicing
}

export interface Pattern {
  name: string;
  role: Role;
  bars: number;
  /** One bar of steps for each time signature that has its own; the others are made from these. */
  steps: Record<WrittenMeter, Step[]>;
}
type WrittenMeter = "4/4" | "3/4" | "6/8" | "5/8";

/** One bar of a pattern in any time signature. */
export function stepsFor(p: Pattern, meter: Meter): Step[] {
  const again = (from: Step[], shift: number, until: number) => [...from, ...from.map((x) => ({ ...x, s: x.s + shift })).filter((x) => x.s < until)];
  switch (meter) {
    case "7/8": return p.steps["4/4"].filter((x) => x.s < 14); // an eighth short of 4/4
    case "5/4": return again(p.steps["4/4"], 16, 20); // one beat more
    case "12/8": return again(p.steps["6/8"], 12, 24); // two bars of 6/8
    default: return p.steps[meter];
  }
}

// GM percussion: 62 muted high conga (slap), 63 open high conga, 64 low conga, 70 maracas.
export const PATTERNS: Record<PatternId, Pattern> = {
  shaker: {
    name: PATTERN_LABELS.shaker, role: "perc", bars: 1,
    steps: {
      "4/4": Array.from({ length: 16 }, (_, s) => ({ s, n: 70, v: [100, 45, 70, 45][s % 4] })),
      "3/4": Array.from({ length: 12 }, (_, s) => ({ s, n: 70, v: s % 4 === 0 ? 100 : s % 2 === 0 ? 70 : 45 })),
      "6/8": Array.from({ length: 12 }, (_, s) => ({ s, n: 70, v: s % 6 === 0 ? 100 : s % 2 === 0 ? 70 : 45 })),
      "5/8": Array.from({ length: 10 }, (_, s) => ({ s, n: 70, v: s === 0 || s === 6 ? 100 : s % 2 === 0 ? 70 : 45 })),
    },
  },
  congas: {
    name: PATTERN_LABELS.congas, role: "perc", bars: 1,
    steps: {
      // A simple tumbao: open high conga, low conga, slaps.
      "4/4": [
        { s: 0, n: 63, v: 70 }, { s: 3, n: 62, v: 95 }, { s: 4, n: 63, v: 60 }, { s: 6, n: 62, v: 90 },
        { s: 7, n: 62, v: 100 }, { s: 8, n: 63, v: 70 }, { s: 11, n: 62, v: 95 }, { s: 12, n: 63, v: 60 },
        { s: 14, n: 64, v: 100 }, { s: 15, n: 64, v: 85 },
      ],
      // Waltz: low on one, slaps and opens on two and three.
      "3/4": [
        { s: 0, n: 64, v: 100 }, { s: 3, n: 62, v: 85 }, { s: 4, n: 63, v: 75 }, { s: 6, n: 63, v: 65 },
        { s: 8, n: 62, v: 90 }, { s: 10, n: 63, v: 70 }, { s: 11, n: 63, v: 60 },
      ],
      // Two big beats per bar (1 and 4 of the six eighths), bembé-flavored.
      "6/8": [
        { s: 0, n: 64, v: 100 }, { s: 2, n: 63, v: 70 }, { s: 4, n: 62, v: 85 }, { s: 6, n: 64, v: 95 },
        { s: 8, n: 63, v: 75 }, { s: 10, n: 62, v: 90 }, { s: 11, n: 63, v: 60 },
      ],
      // Long then short: low congas on eighths 1 and 4.
      "5/8": [
        { s: 0, n: 64, v: 100 }, { s: 2, n: 63, v: 70 }, { s: 4, n: 62, v: 88 },
        { s: 6, n: 64, v: 95 }, { s: 8, n: 62, v: 85 }, { s: 9, n: 63, v: 60 },
      ],
    },
  },
  bassGroove: {
    name: PATTERN_LABELS.bassGroove, role: "rbass", bars: 1,
    steps: {
      // Root, fifth, seventh and octave of the current chord: syncopated, funk-leaning.
      "4/4": [
        { s: 0, o: 0, v: 105, len: 2 }, { s: 3, o: 0, v: 80 }, { s: 6, o: 12, v: 90 }, { s: 8, o: 0, v: 100, len: 2 },
        { s: 10, o: 7, v: 85 }, { s: 11, o: 0, v: 70 }, { s: 14, o: 10, v: 80 }, { s: 15, o: 12, v: 75 },
      ],
      "3/4": [{ s: 0, o: 0, v: 105, len: 4 }, { s: 4, o: 7, v: 85, len: 2 }, { s: 8, o: 12, v: 85, len: 2 }],
      "6/8": [{ s: 0, o: 0, v: 105, len: 3 }, { s: 4, o: 7, v: 80, len: 2 }, { s: 6, o: 0, v: 95, len: 3 }, { s: 10, o: 12, v: 80, len: 2 }],
      "5/8": [{ s: 0, o: 0, v: 105, len: 3 }, { s: 4, o: 7, v: 80, len: 2 }, { s: 6, o: 0, v: 95, len: 2 }, { s: 8, o: 12, v: 80, len: 2 }],
    },
  },
  arp: {
    name: PATTERN_LABELS.arp, role: "riff", bars: 1,
    steps: {
      // Up and down the chord in 8ths, an octave above the pad.
      "4/4": [0, 1, 2, 3, 2, 1, 0, 1].map((tone, k) => ({ s: k * 2, tone, v: k % 4 === 0 ? 90 : 70, len: 2 })),
      "3/4": [0, 1, 2, 3, 2, 1].map((tone, k) => ({ s: k * 2, tone, v: k % 2 === 0 ? 90 : 70, len: 2 })),
      "6/8": [0, 1, 2, 3, 2, 1].map((tone, k) => ({ s: k * 2, tone, v: k % 3 === 0 ? 90 : 70, len: 2 })),
      "5/8": [0, 1, 2, 3, 1].map((tone, k) => ({ s: k * 2, tone, v: k === 0 || k === 3 ? 90 : 70, len: 2 })),
    },
  },
};

export interface PlayingChord {
  rootPc: number;
  voicing: number[];
  /** Semitones above the root of the nth scale note, for parts written in scale steps. */
  scale?: (n: number) => number;
}

interface Active {
  name: string;
  kind: PartKind;
  role: Role;
  pattern?: Pattern;
  part?: Part;
  startStep: number;
  stopStep: number | null;
  /** The bar line the pattern counts from: before startStep when it came in mid-bar. */
  anchor?: number;
}

export class PatternPlayer {
  private active = new Map<string, Active>();
  private lastStep = -1;
  private epoch = -1;
  /** How loud each kind of layer is, in percent. */
  readonly levels: Levels = { drums: 100, percussion: 100, bass: 100, riff: 100 };
  /** Notes waiting for their time: they may fall between 16ths. */
  private waiting: { at: number; note: number; velocity: number; ch: number; ms: number }[] = [];
  private offs: { at: number; bytes: number[] }[] = [];
  private meter: Meter = "4/4";
  private pendingMeter: { meter: Meter; step: number } | null = null;
  readonly bars: BarGrid;

  constructor(
    private readonly o: {
      out: MidiSink;
      clock: Clock;
      chord: () => PlayingChord | null;
      /** What a written part follows when no chord is held (the key's first chord). */
      home?: () => PlayingChord;
      onChange?: () => void;
      /** The new time signature has taken over (on a bar line). */
      onMeter?: (meter: Meter) => void;
      now?: () => number;
      /** Bar lines, shared with the scheduler and the metronome. */
      bars?: BarGrid;
      /** True: start and stop on the next 16th, in step with the bar, instead of on the next bar. */
      immediate?: () => boolean;
      /** How much the beats swing, 0 to 100. */
      swing?: () => number;
    },
  ) {
    this.bars = o.bars ?? new BarGrid();
  }

  get currentMeter() {
    return this.meter;
  }

  /** The time signature waiting for the next bar, if any. */
  get meterChange() {
    return this.pendingMeter?.meter ?? null;
  }

  /** Change the time signature on the next bar line (right away if nothing is running). */
  setMeter(meter: Meter) {
    if (meter === (this.pendingMeter?.meter ?? this.meter)) return;
    if (!this.o.clock.running) {
      this.applyMeter(meter, this.step);
      return;
    }
    this.pendingMeter = { meter, step: this.nextBarStep() };
    this.o.onChange?.();
  }

  private applyMeter(meter: Meter, step: number) {
    this.pendingMeter = null;
    this.meter = meter;
    this.bars.set(meter, step / 4, this.o.clock.epoch);
    // Patterns carry on from this bar line in the new meter.
    for (const a of this.active.values()) if (a.startStep < step || a.anchor !== undefined) Object.assign(a, { startStep: Math.max(a.startStep, step), anchor: undefined });
    for (const a of this.active.values()) if (a.part) a.part = inMeter(a.part, meter);
    this.o.onMeter?.(meter);
    this.o.onChange?.();
  }

  private get now() {
    return this.o.now?.() ?? performance.now();
  }

  isOn(id: PatternId) {
    const a = this.active.get(id);
    return !!a && a.stopStep === null;
  }

  list(): PatternId[] {
    return PATTERN_IDS.filter((id) => this.isOn(id));
  }

  /** Patterns waiting for the next bar to start or stop. */
  pendingChanges(): { name: string; starting: boolean }[] {
    const step = this.step;
    return [...this.active].filter(([, a]) => a.startStep > step || a.stopStep !== null).map(([, a]) => ({ name: a.name.toLowerCase(), starting: a.stopStep === null }));
  }

  /** Every rhythm and part, with whether it is waiting for the bar to come in or go out. */
  layers(): PlayingLayer[] {
    const soon = this.step + SOON_STEPS;
    return [...this.active.values()].flatMap((a): PlayingLayer[] => {
      const layer = { kind: a.kind, pattern: PATTERN_IDS.find((id) => PATTERNS[id] === a.pattern) ?? null };
      if (a.stopStep !== null) return a.stopStep > soon && a.startStep <= soon ? [{ ...layer, state: "leaving" }] : [];
      return [{ ...layer, state: a.startStep > soon ? "coming" : "on" }];
    });
  }

  private get step() {
    return this.o.clock.running ? this.o.clock.position(this.now) * 4 : 0; // 16ths
  }

  private nextBarStep() {
    return Math.round(this.bars.nextBar(this.step / 4, this.o.clock.epoch) * 4);
  }

  /** When a change lands: the next bar, or (immediate) the next 16th, counting from this bar's line. */
  private landing(): { startStep: number; anchor?: number } {
    const bar = this.nextBarStep();
    if (!this.o.immediate?.() || !this.o.clock.running) return { startStep: bar };
    const now = Math.max(Math.ceil(this.step + 0.01), this.lastStep + 1); // steps up to lastStep are already sent
    return now >= bar ? { startStep: bar } : { startStep: now, anchor: bar - Math.round(this.bars.beatsPerBar * 4) };
  }

  start(id: PatternId) {
    if (this.isOn(id)) return;
    const ending = this.active.get(id);
    if (ending) ending.stopStep = null; // it was about to stop: carry on
    this.begin(id, ending ?? { name: PATTERNS[id].name, kind: PATTERN_LAYER[id], role: PATTERNS[id].role, pattern: PATTERNS[id], ...this.landing(), stopStep: null });
  }

  /** Start a written part on the next bar, in place of the one of its kind. */
  startPart(given: Part) {
    const part = inMeter(upgradePart(given), this.pendingMeter?.meter ?? this.meter);
    const key = `part:${part.id}`;
    const a = this.active.get(key);
    if (a && a.stopStep === null) return;
    for (const other of this.active.values()) if (other !== a && other.part?.kind === part.kind) this.end(other);
    if (a) {
      a.stopStep = null; // it was about to stop: carry on
      this.o.onChange?.();
      return;
    }
    this.begin(key, { name: part.name, kind: part.kind, role: PART_ROLE[part.kind], part, ...this.landing(), stopStep: null });
  }

  stopParts(kind?: PartKind) {
    for (const a of this.active.values()) if (a.part && (!kind || a.part.kind === kind)) this.end(a);
    this.o.onChange?.();
  }

  /** The written parts that are playing. */
  parts(): Part[] {
    return [...this.active.values()].flatMap((a) => (a.part && a.stopStep === null ? [a.part] : []));
  }

  /** The kind of the layer that came in last, of those playing. */
  get newest(): PartKind | null {
    return [...this.active.values()].filter((a) => a.stopStep === null).at(-1)?.kind ?? null;
  }

  private begin(key: string, a: Active) {
    // Bass and riff channels carry one line at a time; percussion layers.
    if (a.role !== "perc") for (const other of this.active.values()) if (other !== a && other.role === a.role) this.end(other);
    this.active.set(key, a);
    this.o.onChange?.();
  }

  private end(a: Active) {
    a.stopStep ??= this.landing().startStep;
  }

  stop(id: PatternId) {
    const a = this.active.get(id);
    if (a && a.stopStep === null) {
      this.end(a);
      this.o.onChange?.();
    }
  }

  toggle(id: PatternId) {
    if (this.isOn(id)) this.stop(id);
    else this.start(id);
  }

  stopAllAtBar() {
    for (const a of this.active.values()) this.end(a);
    this.o.onChange?.();
  }

  /** Immediate stop of everything (panic). */
  stopAll() {
    this.active.clear();
    const t = this.now;
    this.offs.forEach((o) => this.o.out.send(o.bytes, t));
    this.offs = [];
    this.waiting = [];
    this.o.onChange?.();
  }

  tick() {
    const { clock } = this.o;
    if (!clock.running) return;
    const t = this.now;
    const due = this.offs.filter((o) => o.at <= t + LOOKAHEAD_MS / 2);
    if (due.length) {
      this.offs = this.offs.filter((o) => o.at > t + LOOKAHEAD_MS / 2);
      due.forEach((o) => this.o.out.send(o.bytes, o.at));
    }
    const step = this.step;
    // The clock jumped (switched to or from the DAW clock, or the DAW restarted): re-base. A page
    // that was only busy for a while is not a jump: everything carries on where the beat is now.
    if (clock.epoch !== this.epoch || Math.ceil(step) < this.lastStep - 8) {
      this.epoch = clock.epoch;
      if (this.pendingMeter) this.applyMeter(this.pendingMeter.meter, Math.ceil(step));
      for (const [id, a] of this.active) {
        if (a.stopStep !== null) this.active.delete(id);
        else Object.assign(a, { startStep: this.nextBarStep(), anchor: undefined });
      }
      this.lastStep = Math.ceil(step) - 1;
      this.o.onChange?.();
    }
    const stepMs = 60000 / clock.bpm / 4;
    const lookahead = step + LOOKAHEAD_MS / stepMs;
    const first = Math.max(this.lastStep + 1, Math.ceil(step - LATE_MS / stepMs));
    if (first > this.lastStep + 1) this.o.onChange?.(); // steps were missed, and a start or stop may have been among them
    for (let s = first; s <= lookahead; s++) {
      const at = clock.timeAt(s / 4);
      if (this.pendingMeter && s >= this.pendingMeter.step) this.applyMeter(this.pendingMeter.meter, s);
      for (const [id, a] of this.active) {
        if (s < a.startStep) continue;
        if (s === a.startStep && a.stopStep === null) this.o.onChange?.(); // it's playing now
        if (a.stopStep !== null && s >= a.stopStep) {
          this.active.delete(id);
          this.o.onChange?.();
          continue;
        }
        const rel = s - (a.anchor ?? a.startStep);
        if (a.pattern) this.playPattern(a.pattern, a.kind, rel, at, stepMs);
        if (a.part) this.playPart(a.part, rel, at, stepMs);
      }
      this.lastStep = s;
    }
    const until = t + LOOKAHEAD_MS + 1; // the 16ths above, give or take a rounding
    const ready = this.waiting.filter((x) => x.at <= until);
    if (!ready.length) return;
    this.waiting = this.waiting.filter((x) => x.at > until);
    ready.sort((a, b) => a.at - b.at).forEach((x) => this.note(x.ch, x.note, x.velocity, x.at, x.ms));
  }

  /** Line up a note `from` 16ths after a bar line; `at` is when that is without swing. */
  private play(kind: PartKind, n: { role: Role; note: number; velocity: number; from: number; length: number; at: number; stepMs: number }) {
    const velocity = Math.min(127, Math.round((n.velocity * this.levels[kind]) / 100));
    if (velocity < 1) return;
    const late = (x: number) => swingDelay(x, this.o.swing?.() ?? 0, this.meter);
    const start = late(n.from);
    this.waiting.push({ at: n.at + start * n.stepMs, note: n.note, velocity, ch: channelOf(n.role), ms: (n.length + late(n.from + n.length) - start) * n.stepMs });
  }

  private note(ch: number, note: number, velocity: number, at: number, ms: number) {
    // The same note again: end the last one first, or its note-off would arrive after this note-on.
    const again = this.offs.filter((o) => o.bytes[0] === (NOTE_OFF | ch) && o.bytes[1] === note);
    if (again.length) {
      this.offs = this.offs.filter((o) => !again.includes(o));
      again.forEach((o) => this.o.out.send(o.bytes, Math.min(o.at, at)));
    }
    this.o.out.send([NOTE_ON | ch, note, velocity], at);
    this.offs.push({ at: at + ms * 0.9, bytes: [NOTE_OFF | ch, note, 0] });
  }

  private playPart(p: Part, rel: number, at: number, stepMs: number) {
    const role = PART_ROLE[p.kind];
    for (const e of partEvents(p, rel, this.meter)) {
      let note: number;
      if (role === "perc") note = DRUM_SOUNDS[e.sound ?? ""];
      else {
        const c = this.o.chord() ?? this.o.home?.();
        if (!c?.scale || e.n === undefined) continue;
        note = bassNote(c.rootPc) + (role === "rbass" ? 12 : 24) + c.scale(Math.round(e.n));
      }
      if (note === undefined) continue;
      this.play(p.kind, { role, note, velocity: e.velocity, from: rel + e.offset, length: e.length, at: at + e.offset * stepMs, stepMs });
    }
  }

  private playPattern(p: Pattern, kind: PartKind, rel: number, at: number, stepMs: number) {
    const pos = rel % (4 * METER_BEATS[this.meter] * p.bars);
    const chord = this.o.chord();
    for (const st of stepsFor(p, this.meter)) {
      if (st.s !== pos) continue;
      let note: number;
      if (st.n !== undefined) note = st.n;
      else if (!chord) continue; // bass and arp need a chord to follow
      else if (st.o !== undefined) note = bassNote(chord.rootPc) + 12 + st.o;
      else note = chord.voicing[(st.tone ?? 0) % chord.voicing.length] + 12;
      this.play(kind, { role: p.role, note, velocity: st.v, from: rel, length: st.len ?? 1, at, stepMs });
    }
  }
}
