// Rhythm patterns a sign can start (B6). Each pattern loops in 16th-note steps on its own
// MIDI channel from the Ableton contract (5 = bass groove, 6 = riff/arp, 10 = percussion).
// Bass and arp follow the current chord, so they change when you sign a new chord.
// Patterns start and stop on the next bar, timed from the clock (internal now, Live's later).
// Pure JS, no DOM. The same player can later play patterns written by the AI bandmate.

import { CONTRACT } from "../ableton-bridge/abletonMidi.js";
import { bassNote } from "../ableton-bridge/theory.js";

const NOTE_ON = 0x90, NOTE_OFF = 0x80;

// Steps: { s: step 0..15 (per bar), n: note or a function(chord) -> note, v: velocity, len: steps }
// For percussion n is a General MIDI drum note (Live's Drum Rack uses the same numbers).
export const PATTERNS = {
  shaker: {
    name: "Shaker", role: "perc", bars: 1,
    steps: Array.from({ length: 16 }, (_, s) => ({ s, n: 70, v: [100, 45, 70, 45][s % 4], len: 1 })),
  },
  congas: {
    name: "Congas", role: "perc", bars: 1,
    // A simple tumbao: low conga on the "and" of 4, open high conga, slaps.
    steps: [
      { s: 0, n: 63, v: 70 }, { s: 3, n: 62, v: 95 }, { s: 4, n: 63, v: 60 }, { s: 6, n: 62, v: 90 },
      { s: 7, n: 62, v: 100 }, { s: 8, n: 63, v: 70 }, { s: 11, n: 62, v: 95 }, { s: 12, n: 63, v: 60 },
      { s: 14, n: 64, v: 100 }, { s: 15, n: 64, v: 85 },
    ].map((x) => ({ len: 1, ...x })),
  },
  bassGroove: {
    name: "Bass groove", role: "rbass", bars: 1,
    // Root, fifth and octave of the current chord: a syncopated, funk-leaning line.
    steps: [
      { s: 0, o: 0, v: 105, len: 2 }, { s: 3, o: 0, v: 80, len: 1 }, { s: 6, o: 12, v: 90, len: 1 },
      { s: 8, o: 0, v: 100, len: 2 }, { s: 10, o: 7, v: 85, len: 1 }, { s: 11, o: 0, v: 70, len: 1 },
      { s: 14, o: 10, v: 80, len: 1 }, { s: 15, o: 12, v: 75, len: 1 },
    ],
  },
  arp: {
    name: "Arpeggio", role: "riff", bars: 1,
    // Up and down through the chord tones in 8th notes, an octave above the pad.
    steps: [0, 1, 2, 3, 2, 1, 0, 1].map((i, k) => ({ s: k * 2, tone: i, v: k % 4 === 0 ? 90 : 70, len: 2 })),
  },
};

export class PatternPlayer {
  /**
   * @param {{ send:(bytes:number[], ts?:number)=>void, clock:object, chord:()=>({rootPc:number, voicing:number[]}|null), onChange?:()=>void }} o
   */
  constructor({ send, clock, chord, onChange }) {
    this.send = send;
    this.clock = clock;
    this.chord = chord;
    this.onChange = onChange ?? (() => {});
    this.active = new Map(); // id -> { startStep, stopStep|null }
    this.lastStep = -1;
    this.offs = []; // { at, bytes }
    this.timer = setInterval(() => this._tick(), 15);
  }

  isOn(id) { return this.active.has(id) && this.active.get(id).stopStep == null; }
  list() { return [...this.active.keys()].filter((id) => this.isOn(id)); }

  get _step() { return this.clock.running ? this.clock.position * 4 : 0; } // 16ths since clock start
  _nextBarStep() { const bar = 16 * (this.clock.beatsPerBar / 4); return Math.ceil((this._step + 0.05) / bar) * bar; }

  start(id) {
    if (!PATTERNS[id]) throw new Error(`no pattern ${id}`);
    if (this.isOn(id)) return;
    this.active.set(id, { startStep: this._nextBarStep(), stopStep: null });
    this.onChange();
  }

  stop(id) {
    const a = this.active.get(id);
    if (a) { a.stopStep = this._nextBarStep(); this.onChange(); }
  }

  toggle(id) { this.isOn(id) ? this.stop(id) : this.start(id); }

  /** Immediate stop of everything (panic). */
  stopAll() {
    this.active.clear();
    const now = performance.now();
    this.offs.forEach((o) => this.send(o.bytes, now));
    this.offs = [];
    this.onChange();
  }

  _tick() {
    if (!this.clock.running) return;
    const now = performance.now();
    // Note-offs that are due.
    const due = this.offs.filter((o) => o.at <= now + 30);
    this.offs = this.offs.filter((o) => o.at > now + 30);
    due.forEach((o) => this.send(o.bytes, o.at));

    // Schedule every 16th that starts within the next 60 ms.
    const stepMs = this.clock.beatMs / 4;
    const lookahead = this._step + 60 / stepMs;
    let s = Math.max(this.lastStep + 1, Math.ceil(this._step));
    for (; s <= lookahead; s++) {
      const at = this.clock.startTime + s * stepMs;
      for (const [id, a] of this.active) {
        if (s < a.startStep) continue;
        if (a.stopStep != null && s >= a.stopStep) { this.active.delete(id); this.onChange(); continue; }
        this._play(PATTERNS[id], s - a.startStep, at, stepMs);
      }
      this.lastStep = s;
    }
  }

  _play(p, rel, at, stepMs) {
    const len = 16 * p.bars;
    const pos = rel % len;
    const ch = CONTRACT.channels[p.role] - 1;
    const chord = this.chord();
    for (const st of p.steps) {
      if (st.s !== pos) continue;
      let note;
      if (p.role === "perc") note = st.n;
      else if (!chord) continue; // bass and arp need a chord to follow
      else if (st.o != null) note = bassNote(chord.rootPc) + 12 + st.o; // 40..63 region
      else note = chord.voicing[st.tone % chord.voicing.length] + 12;
      this.send([NOTE_ON | ch, note, st.v], at);
      this.offs.push({ at: at + (st.len ?? 1) * stepMs * 0.9, bytes: [NOTE_OFF | ch, note, 0] });
    }
  }
}
