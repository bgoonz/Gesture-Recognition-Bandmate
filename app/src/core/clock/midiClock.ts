import { now as perfNow, type Clock } from "./clock";

/**
 * Follows the DAW's MIDI clock (24 ticks per quarter note, Start/Continue/Stop, Song Position).
 * Feed it raw MIDI with `handle(data, timeStamp)`; services/midi.ts wires it to a MIDIInput.
 * `ticks` is the index of the last tick received, and the first tick after Start is tick 0:
 * it marks the downbeat, so beat position `ticks / 24` is exactly when that tick arrived.
 */
export class MidiClock implements Clock {
  readonly beatsPerBar: number;
  running = false;
  epoch = 0;
  ticks = -1;
  lastTickTime: number | null = null;
  onTransport: ((state: "start" | "continue" | "stop") => void) | null = null;
  private lastSeen: number | null = null;
  private intervals: number[] = [];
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

  /** How unevenly the ticks arrive: the spread (standard deviation, ms) of the gaps between them. */
  get jitterMs() {
    const mean = this.tickMs;
    return Math.sqrt(this.intervals.reduce((s, x) => s + (x - mean) ** 2, 0) / Math.max(1, this.intervals.length));
  }

  /** True while the DAW's clock or transport messages are arriving (Logic sends clock only while it plays). */
  get alive() {
    return this.lastSeen !== null && this.now() - this.lastSeen < 500;
  }

  position(t = this.now()) {
    if (!this.running || this.lastTickTime === null) return 0;
    const frac = Math.min(1, Math.max(0, (t - this.lastTickTime) / this.tickMs));
    return Math.max(0, (this.ticks + frac) / 24);
  }

  timeAt(pos: number) {
    const base = this.lastTickTime ?? this.now();
    return base + (pos * 24 - this.ticks) * this.tickMs;
  }

  handle(data: ArrayLike<number>, timeStamp = this.now()) {
    const status = data[0];
    this.lastSeen = timeStamp;
    if (status === 0xf8) {
      if (this.lastTickTime !== null) {
        const gap = timeStamp - this.lastTickTime;
        if (gap < 200) this.intervals.push(gap); // ignore gaps across a stop
        if (this.intervals.length > 48) this.intervals.shift();
      }
      this.lastTickTime = timeStamp;
      if (!this.running) return;
      this.ticks++;
    } else if (status === 0xfa) {
      this.ticks = -1; // the next tick is the downbeat
      this.running = true;
      this.epoch++;
      this.onTransport?.("start");
    } else if (status === 0xfb) {
      this.running = true;
      this.onTransport?.("continue");
    } else if (status === 0xfc) {
      this.running = false;
      this.epoch++;
      this.onTransport?.("stop");
    } else if (status === 0xf2) {
      this.ticks = (data[1] | (data[2] << 7)) * 6 - 1; // Song Position Pointer, in 16ths; the next tick is that position
      this.epoch++;
    }
  }
}

/** Uses the DAW clock while its transport runs and its clock keeps arriving, otherwise the app's own clock. */
export class ClockRouter implements Clock {
  external: MidiClock | null = null;
  private last: Clock;
  private switches = 0;
  constructor(readonly internal: Clock) {
    this.last = internal;
  }

  get active(): Clock {
    return this.pick();
  }
  private pick(): Clock {
    const a = this.external?.running && this.external.alive ? this.external : this.internal;
    if (a !== this.last) {
      this.last = a;
      this.switches++; // counted when noticed, so epoch changes whenever the source does
    }
    return a;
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
  get epoch() {
    this.pick();
    return this.switches + this.internal.epoch + (this.external?.epoch ?? 0);
  }
  position(t?: number) {
    return this.active.position(t);
  }
  timeAt(pos: number) {
    return this.active.timeAt(pos);
  }
}
