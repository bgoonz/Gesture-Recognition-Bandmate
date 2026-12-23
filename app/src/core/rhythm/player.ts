// Rhythm patterns a sign can start. Each loops in 16th-note steps on its own channel of the
// contract (5 bass groove, 6 riff/arp, 10 percussion). Bass and arp follow the current chord.
// Patterns start and stop on the next bar, timed from the clock (the DAW's or the app's);
// the scheduler calls tick() and every note goes out LOOKAHEAD_MS early with its own timestamp.
import type { Clock } from "../clock/clock";
import { channelOf, NOTE_OFF, NOTE_ON, type MidiSink, type Role } from "../midi/contract";
import { PATTERN_IDS, PATTERN_LABELS, type PatternId } from "../intents/intents";
import { BarGrid, METER_BEATS, type Meter } from "../music/meter";
import { bassNote } from "../music/theory";
import { toPattern, type Part, type PartKind } from "./part";
import { LOOKAHEAD_MS } from "../scheduler/scheduler";

export interface Step {
  s: number; // 16th step in the bar (0..15 in 4/4, 0..11 in 3/4 and 6/8, 0..9 in 5/8)
  v: number; // velocity
  len?: number; // in steps
  n?: number; // fixed note (percussion: General MIDI drum note)
  o?: number; // bass: semitones above the chord root
  scale?: number; // a written part: scale steps above the chord root
  tone?: number; // arp: index into the chord voicing
}

export interface Pattern {
  name: string;
  role: Role;
  bars: number;
  /** One bar of steps for each time signature. */
  steps: Record<Meter, Step[]>;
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
  pattern: Pattern;
  part?: Part;
  startStep: number;
  stopStep: number | null;
  /** The bar line the pattern counts from: before startStep when it came in mid-bar. */
  anchor?: number;
}

export class PatternPlayer {
  private active = new Map<string, Active>();
  private lastStep = -1;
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
    return [...this.active].filter(([, a]) => a.startStep > step || a.stopStep !== null).map(([, a]) => ({ name: a.pattern.name.toLowerCase(), starting: a.stopStep === null }));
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
    this.begin(id, ending ?? { pattern: PATTERNS[id], ...this.landing(), stopStep: null });
  }

  /** Start a written part on the next bar, in place of the one of its kind. */
  startPart(part: Part) {
    const key = `part:${part.id}`;
    const a = this.active.get(key);
    if (a && a.stopStep === null) return;
    for (const other of this.active.values()) if (other !== a && other.part?.kind === part.kind) this.end(other);
    if (a) {
      a.stopStep = null; // it was about to stop: carry on
      this.o.onChange?.();
      return;
    }
    this.begin(key, { pattern: toPattern(part), part, ...this.landing(), stopStep: null });
  }

  stopParts(kind?: PartKind) {
    for (const a of this.active.values()) if (a.part && (!kind || a.part.kind === kind)) this.end(a);
    this.o.onChange?.();
  }

  /** The written parts that are playing. */
  parts(): Part[] {
    return [...this.active.values()].flatMap((a) => (a.part && a.stopStep === null ? [a.part] : []));
  }

  private begin(key: string, a: Active) {
    // Bass and riff channels carry one line at a time; percussion layers.
    if (a.pattern.role !== "perc") for (const other of this.active.values()) if (other !== a && other.pattern.role === a.pattern.role) this.end(other);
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
    // The clock jumped (switched to or from the DAW clock, or the DAW restarted): re-base.
    if (Math.abs(Math.ceil(step) - (this.lastStep + 1)) > 8) {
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
    for (let s = Math.max(this.lastStep + 1, Math.ceil(step)); s <= lookahead; s++) {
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
        this.play(a.pattern, s - (a.anchor ?? a.startStep), at, stepMs);
      }
      this.lastStep = s;
    }
  }

  private play(p: Pattern, rel: number, at: number, stepMs: number) {
    const pos = rel % (4 * METER_BEATS[this.meter] * p.bars);
    const ch = channelOf(p.role);
    const chord = this.o.chord();
    for (const st of p.steps[this.meter]) {
      if (st.s !== pos) continue;
      let note: number;
      if (st.n !== undefined) note = st.n;
      else if (st.scale !== undefined) {
        const c = chord ?? this.o.home?.();
        if (!c?.scale) continue;
        note = bassNote(c.rootPc) + (p.role === "rbass" ? 12 : 24) + c.scale(st.scale);
      } else if (!chord) continue; // bass and arp need a chord to follow
      else if (st.o !== undefined) note = bassNote(chord.rootPc) + 12 + st.o;
      else note = chord.voicing[(st.tone ?? 0) % chord.voicing.length] + 12;
      this.o.out.send([NOTE_ON | ch, note, st.v], at);
      this.offs.push({ at: at + (st.len ?? 1) * stepMs * 0.9, bytes: [NOTE_OFF | ch, note, 0] });
    }
  }
}
