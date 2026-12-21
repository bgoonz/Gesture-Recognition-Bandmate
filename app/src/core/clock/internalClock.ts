import { now as perfNow, type Clock, type Quantize } from "./clock";

/** The app's own beat clock, used when no DAW clock is running. */
export class InternalClock implements Clock {
  bpm: number;
  readonly beatsPerBar: number;
  running = false;
  startTime = 0;
  onBeat: ((beat: number) => void) | null = null;
  private pending: { at: number; fn: () => void }[] = [];
  private timer: ReturnType<typeof setInterval> | null = null;
  private lastBeat = -1;
  private readonly now: () => number;

  constructor({ bpm = 90, beatsPerBar = 4, now = perfNow } = {}) {
    this.bpm = bpm;
    this.beatsPerBar = beatsPerBar;
    this.now = now;
  }

  get beatMs() {
    return 60000 / this.bpm;
  }

  position(t = this.now()) {
    return this.running ? (t - this.startTime) / this.beatMs : 0;
  }

  timeAt(pos: number) {
    return this.startTime + pos * this.beatMs;
  }

  start({ tick = true } = {}) {
    this.running = true;
    this.startTime = this.now();
    this.lastBeat = -1;
    if (tick) this.timer = setInterval(() => this.tick(), 5);
  }

  stop() {
    this.running = false;
    if (this.timer) clearInterval(this.timer);
    const due = this.pending;
    this.pending = [];
    due.forEach((p) => p.fn());
  }

  /** Change tempo without jumping: the current beat position is kept. */
  setBpm(bpm: number) {
    const pos = this.position();
    this.bpm = bpm;
    if (this.running) this.startTime = this.now() - pos * this.beatMs;
  }

  schedule(fn: () => void, quantize: Quantize) {
    if (!this.running || quantize === "none") return fn();
    const unit = quantize === "beat" ? 1 : this.beatsPerBar;
    const target = Math.ceil((this.position() + 0.02) / unit) * unit;
    this.pending.push({ at: this.timeAt(target), fn });
  }

  clearPending() {
    this.pending = [];
  }

  /** Runs due callbacks and beat notifications. Called on a timer; public for tests. */
  tick() {
    const t = this.now();
    const due = this.pending.filter((p) => p.at <= t);
    if (due.length) {
      this.pending = this.pending.filter((p) => p.at > t);
      due.forEach((p) => p.fn());
    }
    const b = Math.floor(this.position(t));
    if (b !== this.lastBeat) {
      this.lastBeat = b;
      this.onBeat?.(b);
    }
  }
}

/** Tap tempo: the average gap between the last few taps, if they are steady enough. */
export class TapTempo {
  private taps: number[] = [];

  tap(t = perfNow()): number | null {
    if (this.taps.length && t - this.taps[this.taps.length - 1] > 2000) this.taps = []; // a pause starts over
    this.taps.push(t);
    if (this.taps.length > 6) this.taps.shift();
    if (this.taps.length < 3) return null;
    const gaps = this.taps.slice(1).map((x, i) => x - this.taps[i]);
    const avg = gaps.reduce((a, b) => a + b, 0) / gaps.length;
    return Math.round(Math.max(40, Math.min(220, 60000 / avg)));
  }
}
