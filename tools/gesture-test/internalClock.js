// InternalClock: a stand-in for MidiClock (../ableton-bridge/abletonMidi.js) when there is
// no Ableton sending MIDI clock. Same `running` + `schedule(fn, quantize)` shape, so
// AbletonMidiEngine quantizes chord changes to the beat or bar the same way. When Live is
// connected, swap in MidiClock and the engine follows Live (and the drummer) instead.

export class InternalClock {
  constructor({ bpm = 90, beatsPerBar = 4, onBeat } = {}) {
    this.bpm = bpm;
    this.beatsPerBar = beatsPerBar;
    this.onBeat = onBeat; // (beatIndex) => void
    this.running = false;
    this.startTime = 0;
    this.pending = []; // { at (ms), fn }
    this._timer = null;
    this._lastBeat = -1;
  }

  get beatMs() {
    return 60000 / this.bpm;
  }

  /** Current position in beats since start (fractional). */
  get position() {
    return this.running ? (performance.now() - this.startTime) / this.beatMs : 0;
  }

  get beat() {
    return Math.floor(this.position);
  }

  start() {
    this.running = true;
    this.startTime = performance.now();
    this._lastBeat = -1;
    this._timer = setInterval(() => this._tick(), 5);
  }

  stop() {
    this.running = false;
    clearInterval(this._timer);
    const due = this.pending;
    this.pending = [];
    due.forEach((p) => p.fn());
  }

  setBpm(bpm) {
    // Keep the current beat position when the tempo changes.
    const pos = this.position;
    this.bpm = bpm;
    if (this.running) this.startTime = performance.now() - pos * this.beatMs;
  }

  schedule(fn, quantize = "bar") {
    if (!this.running || quantize === "none") return fn();
    const unit = quantize === "beat" ? 1 : this.beatsPerBar;
    const target = Math.ceil((this.position + 0.02) / unit) * unit;
    this.pending.push({ at: this.startTime + target * this.beatMs, fn });
  }

  _tick() {
    const now = performance.now();
    const due = this.pending.filter((p) => p.at <= now);
    if (due.length) {
      this.pending = this.pending.filter((p) => p.at > now);
      due.forEach((p) => p.fn());
    }
    const b = this.beat;
    if (b !== this._lastBeat) {
      this._lastBeat = b;
      this.onBeat?.(b);
    }
  }
}
