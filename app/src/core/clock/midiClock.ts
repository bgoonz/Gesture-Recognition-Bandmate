import { now as perfNow, type Clock, type Quantize } from "./clock";

/**
 * Follows the DAW's MIDI clock (24 ticks per quarter note, Start/Continue/Stop, Song Position).
 * Feed it raw MIDI with `handle(data, timeStamp)`; services/midi.ts wires it to a MIDIInput.
 */
export class MidiClock implements Clock {
  readonly beatsPerBar: number;
  running = false;
  ticks = 0;
  lastTickTime: number | null = null;
  onBeat: ((beat: number) => void) | null = null;
  onTransport: ((state: "start" | "continue" | "stop") => void) | null = null;
  private intervals: number[] = [];
  private pending: { atTick: number; fn: () => void }[] = [];
  private readonly now: () => number;

  constructor({ beatsPerBar = 4, now = perfNow } = {}) {
    this.beatsPerBar = beatsPerBar;
    this.now = now;
  }

  /** Measured ms per tick (120 BPM until enough ticks have arrived). */
  get tickMs() {
    if (this.intervals.length < 6) return 60000 / 120 / 24;
    return this.intervals.reduce((a, b) => a + b, 0) / this.intervals.length;
  }

  get bpm() {
    return 60000 / (this.tickMs * 24);
  }

  /** True while ticks are arriving (Logic sends clock only while its transport plays). */
  get alive() {
    return this.lastTickTime !== null && this.now() - this.lastTickTime < 500;
  }

  position(t = this.now()) {
    if (!this.running || this.lastTickTime === null) return 0;
    const frac = Math.min(1, Math.max(0, (t - this.lastTickTime) / this.tickMs));
    return (this.ticks + frac) / 24;
  }

  timeAt(pos: number) {
    const base = this.lastTickTime ?? this.now();
    return base + (pos * 24 - this.ticks) * this.tickMs;
  }

  schedule(fn: () => void, quantize: Quantize) {
    if (!this.running || quantize === "none") return fn();
    const unit = quantize === "beat" ? 24 : 24 * this.beatsPerBar;
    this.pending.push({ atTick: Math.ceil((this.ticks + 1) / unit) * unit, fn });
  }

  clearPending() {
    this.pending = [];
  }

  handle(data: ArrayLike<number>, timeStamp = this.now()) {
    const status = data[0];
    if (status === 0xf8) {
      if (this.lastTickTime !== null) {
        const gap = timeStamp - this.lastTickTime;
        if (gap < 200) this.intervals.push(gap); // ignore gaps across a stop
        if (this.intervals.length > 48) this.intervals.shift();
      }
      this.lastTickTime = timeStamp;
      if (!this.running) return;
      this.ticks++;
      const due = this.pending.filter((p) => p.atTick <= this.ticks);
      if (due.length) {
        this.pending = this.pending.filter((p) => p.atTick > this.ticks);
        due.forEach((p) => p.fn());
      }
      if (this.ticks % 24 === 0) this.onBeat?.(this.ticks / 24);
    } else if (status === 0xfa) {
      this.ticks = 0;
      this.running = true;
      this.onTransport?.("start");
      this.onBeat?.(0);
    } else if (status === 0xfb) {
      this.running = true;
      this.onTransport?.("continue");
    } else if (status === 0xfc) {
      this.running = false;
      const due = this.pending; // a stopped transport must never swallow a change
      this.pending = [];
      due.forEach((p) => p.fn());
      this.onTransport?.("stop");
    } else if (status === 0xf2) {
      this.ticks = (data[1] | (data[2] << 7)) * 6; // Song Position Pointer, in 16ths
    }
  }
}

/** Uses the DAW clock while its transport runs, otherwise the app's own clock. */
export class ClockRouter implements Clock {
  external: MidiClock | null = null;
  constructor(readonly internal: Clock) {}

  get active(): Clock {
    return this.external?.running ? this.external : this.internal;
  }
  get following() {
    return this.active !== this.internal;
  }
  get running() {
    return this.active.running;
  }
  get beatsPerBar() {
    return this.active.beatsPerBar;
  }
  get bpm() {
    return this.active.bpm;
  }
  position(t?: number) {
    return this.active.position(t);
  }
  timeAt(pos: number) {
    return this.active.timeAt(pos);
  }
  schedule(fn: () => void, q: Quantize) {
    this.active.schedule(fn, q);
  }
  clearPending() {
    this.internal.clearPending();
    this.external?.clearPending();
  }
}
