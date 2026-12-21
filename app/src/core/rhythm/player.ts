// Rhythm patterns a sign can start. Each loops in 16th-note steps on its own channel of the
// contract (5 bass groove, 6 riff/arp, 10 percussion). Bass and arp follow the current chord.
// Patterns start and stop on the next bar, timed from the clock (the DAW's or the app's).
import type { Clock } from "../clock/clock";
import { channelOf, NOTE_OFF, NOTE_ON, type MidiSink, type Role } from "../midi/contract";
import { PATTERN_IDS, PATTERN_LABELS, type PatternId } from "../intents/intents";
import { bassNote } from "../music/theory";

interface Step {
  s: number; // step 0..15 in the bar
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
  steps: Step[];
}

export const PATTERNS: Record<PatternId, Pattern> = {
  shaker: {
    name: PATTERN_LABELS.shaker, role: "perc", bars: 1,
    steps: Array.from({ length: 16 }, (_, s) => ({ s, n: 70, v: [100, 45, 70, 45][s % 4] })),
  },
  congas: {
    name: PATTERN_LABELS.congas, role: "perc", bars: 1,
    // A simple tumbao: open high conga, low conga, slaps.
    steps: [
      { s: 0, n: 63, v: 70 }, { s: 3, n: 62, v: 95 }, { s: 4, n: 63, v: 60 }, { s: 6, n: 62, v: 90 },
      { s: 7, n: 62, v: 100 }, { s: 8, n: 63, v: 70 }, { s: 11, n: 62, v: 95 }, { s: 12, n: 63, v: 60 },
      { s: 14, n: 64, v: 100 }, { s: 15, n: 64, v: 85 },
    ],
  },
  bassGroove: {
    name: PATTERN_LABELS.bassGroove, role: "rbass", bars: 1,
    // Root, fifth, seventh and octave of the current chord: syncopated, funk-leaning.
    steps: [
      { s: 0, o: 0, v: 105, len: 2 }, { s: 3, o: 0, v: 80 }, { s: 6, o: 12, v: 90 }, { s: 8, o: 0, v: 100, len: 2 },
      { s: 10, o: 7, v: 85 }, { s: 11, o: 0, v: 70 }, { s: 14, o: 10, v: 80 }, { s: 15, o: 12, v: 75 },
    ],
  },
  arp: {
    name: PATTERN_LABELS.arp, role: "riff", bars: 1,
    // Up and down the chord in 8ths, an octave above the pad.
    steps: [0, 1, 2, 3, 2, 1, 0, 1].map((tone, k) => ({ s: k * 2, tone, v: k % 4 === 0 ? 90 : 70, len: 2 })),
  },
};

export interface PlayingChord {
  rootPc: number;
  voicing: number[];
}

interface Active {
  startStep: number;
  stopStep: number | null;
}

export class PatternPlayer {
  private active = new Map<PatternId, Active>();
  private lastStep = -1;
  private offs: { at: number; bytes: number[] }[] = [];
  private timer: ReturnType<typeof setInterval> | null = null;

  constructor(
    private readonly o: {
      out: MidiSink;
      clock: Clock;
      chord: () => PlayingChord | null;
      onChange?: () => void;
      now?: () => number;
    },
  ) {}

  private get now() {
    return this.o.now?.() ?? performance.now();
  }

  /** Begin the scheduling timer (tests call tick() themselves). */
  run() {
    this.timer ??= setInterval(() => this.tick(), 15);
  }

  dispose() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  isOn(id: PatternId) {
    const a = this.active.get(id);
    return !!a && a.stopStep === null;
  }

  list(): PatternId[] {
    return PATTERN_IDS.filter((id) => this.isOn(id));
  }

  /** Patterns waiting for the next bar to start or stop. */
  pendingChanges(): { id: PatternId; starting: boolean }[] {
    const step = this.step;
    return [...this.active].filter(([, a]) => a.startStep > step || a.stopStep !== null).map(([id, a]) => ({ id, starting: a.stopStep === null }));
  }

  private get step() {
    return this.o.clock.running ? this.o.clock.position(this.now) * 4 : 0; // 16ths
  }

  private nextBarStep() {
    const bar = 4 * this.o.clock.beatsPerBar;
    return Math.ceil((this.step + 0.05) / bar) * bar;
  }

  start(id: PatternId) {
    if (this.isOn(id)) return;
    this.active.set(id, { startStep: this.nextBarStep(), stopStep: null });
    this.o.onChange?.();
  }

  stop(id: PatternId) {
    const a = this.active.get(id);
    if (a && a.stopStep === null) {
      a.stopStep = this.nextBarStep();
      this.o.onChange?.();
    }
  }

  toggle(id: PatternId) {
    if (this.isOn(id)) this.stop(id);
    else this.start(id);
  }

  stopAllAtBar() {
    this.list().forEach((id) => this.stop(id));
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
    const due = this.offs.filter((o) => o.at <= t + 30);
    if (due.length) {
      this.offs = this.offs.filter((o) => o.at > t + 30);
      due.forEach((o) => this.o.out.send(o.bytes, o.at));
    }
    const step = this.step;
    // The clock jumped (switched to or from the DAW clock, or the DAW restarted): re-base.
    if (Math.abs(Math.ceil(step) - (this.lastStep + 1)) > 8) {
      for (const [id, a] of this.active) {
        if (a.stopStep !== null) this.active.delete(id);
        else a.startStep = this.nextBarStep();
      }
      this.lastStep = Math.ceil(step) - 1;
      this.o.onChange?.();
    }
    const stepMs = 60000 / clock.bpm / 4;
    const lookahead = step + 60 / stepMs; // schedule 60 ms ahead
    for (let s = Math.max(this.lastStep + 1, Math.ceil(step)); s <= lookahead; s++) {
      const at = clock.timeAt(s / 4);
      for (const [id, a] of this.active) {
        if (s < a.startStep) continue;
        if (a.stopStep !== null && s >= a.stopStep) {
          this.active.delete(id);
          this.o.onChange?.();
          continue;
        }
        this.play(PATTERNS[id], s - a.startStep, at, stepMs);
      }
      this.lastStep = s;
    }
  }

  private play(p: Pattern, rel: number, at: number, stepMs: number) {
    const pos = rel % (16 * p.bars);
    const ch = channelOf(p.role);
    const chord = this.o.chord();
    for (const st of p.steps) {
      if (st.s !== pos) continue;
      let note: number;
      if (st.n !== undefined) note = st.n;
      else if (!chord) continue; // bass and arp need a chord to follow
      else if (st.o !== undefined) note = bassNote(chord.rootPc) + 12 + st.o;
      else note = chord.voicing[(st.tone ?? 0) % chord.voicing.length] + 12;
      this.o.out.send([NOTE_ON | ch, note, st.v], at);
      this.offs.push({ at: at + (st.len ?? 1) * stepMs * 0.9, bytes: [NOTE_OFF | ch, note, 0] });
    }
  }
}
