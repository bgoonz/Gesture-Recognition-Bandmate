// BandmateMidiEngine: turns bandmate "intents" into MIDI for the DAW (Logic Pro on the
// drummer's Mac). The contract (channels, notes, CCs) is documented in
// docs/integrations/logic-integration.md. It is plain MIDI on purpose: tracks listen on a channel, and
// scene (Live Loops) triggers and macros are Learned controller assignments in Logic.

import { diatonicChord, voiceLead, bassNote } from "./theory.js";

// ---- The contract (keep in sync with docs/integrations/logic-integration.md) ----
export const CONTRACT = Object.freeze({
  // 1-based, as DAWs show them. 5, 6 and 10 carry rhythm patterns (gesture-started now, AI-written later).
  channels: { pad: 1, keys: 2, bass: 3, drone: 4, rbass: 5, riff: 6, perc: 10, control: 16 },
  sceneNoteBase: 36, // control channel: note 36 = scene 1 ... note 43 = scene 8
  sceneCount: 8,
  stopAllNote: 48, // control channel: Learned to Live Loops "stop all" (or transport Stop)
  macroCCs: [20, 21, 22, 23], // control channel: Learned to Smart Controls (intensity, brightness, ...)
});

const NOTE_ON = 0x90;
const NOTE_OFF = 0x80;
const CC = 0xb0;

/** Tracks the DAW's MIDI clock (24 ticks per quarter note) to quantize changes. */
export class MidiClock {
  constructor({ beatsPerBar = 4, onTick, onTransport } = {}) {
    this.beatsPerBar = beatsPerBar;
    this.ticks = 0; // since Start / song position
    this.running = false;
    this.lastTickTime = null;
    this.tickIntervals = [];
    this.onTick = onTick;
    this.onTransport = onTransport;
    this.pending = []; // { atTick, fn }
    this.input = null;
    this._handler = (e) => this._onMessage(e);
  }

  attach(input) {
    if (this.input) this.input.removeEventListener("midimessage", this._handler);
    this.input = input;
    if (input) input.addEventListener("midimessage", this._handler);
  }

  get bpm() {
    if (this.tickIntervals.length < 12) return null;
    const avg = this.tickIntervals.reduce((a, b) => a + b, 0) / this.tickIntervals.length;
    return 60000 / (avg * 24);
  }

  get beat() {
    return Math.floor(this.ticks / 24);
  }

  /** Run fn at the next beat ("beat") or bar ("bar") boundary; immediately if clock is not running. */
  schedule(fn, quantize = "bar") {
    if (!this.running || quantize === "none") return fn();
    const unit = quantize === "beat" ? 24 : 24 * this.beatsPerBar;
    const atTick = Math.ceil((this.ticks + 1) / unit) * unit;
    this.pending.push({ atTick, fn });
  }

  _onMessage({ data, timeStamp }) {
    const status = data[0];
    if (status === 0xf8) {
      if (this.lastTickTime !== null) {
        this.tickIntervals.push(timeStamp - this.lastTickTime);
        if (this.tickIntervals.length > 48) this.tickIntervals.shift();
      }
      this.lastTickTime = timeStamp;
      if (!this.running) return;
      this.ticks++;
      const due = this.pending.filter((p) => p.atTick <= this.ticks);
      this.pending = this.pending.filter((p) => p.atTick > this.ticks);
      due.forEach((p) => p.fn());
      this.onTick?.(this);
    } else if (status === 0xfa) {
      // Start
      this.ticks = 0;
      this.running = true;
      this.onTransport?.("start", this);
    } else if (status === 0xfb) {
      this.running = true;
      this.onTransport?.("continue", this);
    } else if (status === 0xfc) {
      this.running = false;
      // Flush anything waiting so a stopped transport never swallows a change.
      const due = this.pending;
      this.pending = [];
      due.forEach((p) => p.fn());
      this.onTransport?.("stop", this);
    } else if (status === 0xf2) {
      // Song Position Pointer, in 16th notes (6 ticks each)
      this.ticks = (data[1] | (data[2] << 7)) * 6;
    }
  }
}

export class BandmateMidiEngine {
  /**
   * @param {object} opts
   * @param {MIDIOutput} [opts.output]
   * @param {MidiClock} [opts.clock]
   * @param {(line: string) => void} [opts.log]
   */
  constructor({ output = null, clock = null, log = () => {} } = {}) {
    this.output = output;
    this.clock = clock;
    this.log = log;
    this.key = { tonic: "C", mode: "major" };
    this.sevenths = false;
    this.quantize = "bar"; // "none" | "beat" | "bar"
    this.velocity = 90;
    this.held = { pad: [], keys: [], bass: [], drone: [] }; // notes currently on, per role
    this.lastVoicing = null;
    this.currentChord = null;
  }

  setOutput(output) {
    this.panic();
    this.output = output;
  }

  // ---------- low-level ----------
  _send(bytes, label) {
    if (!this.output) {
      this.log(`(no output) ${label}`);
      return;
    }
    this.output.send(bytes);
  }

  _ch(role) {
    return CONTRACT.channels[role] - 1;
  }

  _notesOn(role, notes, velocity = this.velocity) {
    const ch = this._ch(role);
    notes.forEach((n) => this._send([NOTE_ON | ch, n, velocity], `on ${role} ${n}`));
    this.held[role] = [...this.held[role], ...notes];
  }

  _notesOff(role) {
    const ch = this._ch(role);
    this.held[role].forEach((n) => this._send([NOTE_OFF | ch, n, 0], `off ${role} ${n}`));
    this.held[role] = [];
  }

  /** Replace held notes on a role, legato style: new notes on first, then old ones off. */
  _swap(role, notes, velocity) {
    const old = this.held[role];
    const ch = this._ch(role);
    const keep = notes.filter((n) => old.includes(n));
    const start = notes.filter((n) => !old.includes(n));
    const stop = old.filter((n) => !notes.includes(n));
    start.forEach((n) => this._send([NOTE_ON | ch, n, velocity ?? this.velocity], `on ${role} ${n}`));
    stop.forEach((n) => this._send([NOTE_OFF | ch, n, 0], `off ${role} ${n}`));
    this.held[role] = [...keep, ...start];
  }

  _control(bytes, label) {
    this._send(bytes, label);
  }

  // ---------- intents ----------
  setKey(tonic, mode) {
    this.key = { tonic, mode };
    this.log(`key ${tonic} ${mode}`);
  }

  /** SET_CHORD: degree 0..6 in the current key. Plays pad + keys + bass. */
  setChord(degree, { roles = ["pad", "keys", "bass"] } = {}) {
    const chord = diatonicChord(this.key.tonic, this.key.mode, degree, { sevenths: this.sevenths });
    this.clock
      ? this.clock.schedule(() => this._playChord(chord, roles), this.quantize)
      : this._playChord(chord, roles);
    return chord;
  }

  _playChord(chord, roles) {
    const voicing = voiceLead(chord.pitchClasses, this.lastVoicing);
    this.lastVoicing = voicing;
    this.currentChord = chord;
    if (roles.includes("pad")) this._swap("pad", voicing);
    if (roles.includes("keys")) this._swap("keys", voicing.map((n) => n + 12));
    if (roles.includes("bass")) this._swap("bass", [bassNote(chord.rootPc)]);
    this.log(`chord ${chord.numeral} = ${chord.name}`);
  }

  /** DRONE_ON: root + fifth (+ octave) of the key, or of a given pitch class. */
  droneOn(pitchClass = null) {
    const root = pitchClass ?? diatonicChord(this.key.tonic, this.key.mode, 0).rootPc;
    const base = 36 + root; // C2 region
    const notes = [base, base + 7, base + 12];
    const run = () => {
      this._swap("drone", notes, 80);
      this.log(`drone on ${notes.join(",")}`);
    };
    this.clock ? this.clock.schedule(run, this.quantize) : run();
  }

  droneOff() {
    const run = () => {
      this._notesOff("drone");
      this.log("drone off");
    };
    this.clock ? this.clock.schedule(run, this.quantize) : run();
  }

  /** Release the chord roles (pad, keys, bass) but leave the drone. */
  chordOff() {
    const run = () => {
      ["pad", "keys", "bass"].forEach((r) => this._notesOff(r));
      this.currentChord = null;
      this.log("chord off");
    };
    this.clock ? this.clock.schedule(run, this.quantize) : run();
  }

  /**
   * SET_SCENE: trigger a Learned Live Loops scene (1-based). Not quantized here: Logic's
   * Live Loops quantize setting handles it, which keeps scenes tight even without clock.
   */
  launchScene(scene) {
    if (scene < 1 || scene > CONTRACT.sceneCount) throw new Error(`scene ${scene} out of range`);
    const ch = this._ch("control");
    const note = CONTRACT.sceneNoteBase + scene - 1;
    this._control([NOTE_ON | ch, note, 127], `scene ${scene}`);
    this._control([NOTE_OFF | ch, note, 0], `scene ${scene} off`);
    this.log(`launch scene ${scene}`);
  }

  /** STOP_ALL: the DAW's stop-all control, and release every held note. */
  stopAll() {
    const ch = this._ch("control");
    this._control([NOTE_ON | ch, CONTRACT.stopAllNote, 127], "stop all");
    this._control([NOTE_OFF | ch, CONTRACT.stopAllNote, 0], "stop all off");
    this.panic();
    this.log("stop all");
  }

  /** Macro CC (index 0..3) value 0..127, e.g. intensity. */
  setMacro(index, value) {
    const ch = this._ch("control");
    const cc = CONTRACT.macroCCs[index];
    const v = Math.max(0, Math.min(127, Math.round(value)));
    this._control([CC | ch, cc, v], `macro ${index + 1} = ${v}`);
  }

  /** Release everything this engine holds, plus All Notes Off on each role channel. */
  panic() {
    Object.keys(this.held).forEach((r) => this._notesOff(r));
    if (this.output) {
      Object.values(CONTRACT.channels).forEach((c) => this.output.send([CC | (c - 1), 123, 0]));
    }
    this.lastVoicing = null;
    this.currentChord = null;
  }
}
