import { now as perfNow, type Clock } from "./clock";

/** The app's own beat clock, used when no DAW clock is running. */
export class InternalClock implements Clock {
  bpm: number;
  readonly beatsPerBar: number;
  running = false;
  epoch = 0;
  startTime = 0;
  onBeat: ((beat: number) => void) | null = null;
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

  start() {
    this.running = true;
    this.epoch++;
    this.startTime = this.now();
    this.lastBeat = -1;
  }

  stop() {
    this.running = false;
    this.epoch++;
  }

  /** Change tempo without jumping: the current beat position is kept. */
  setBpm(bpm: number) {
    const pos = this.position();
    this.bpm = bpm;
    if (this.running) this.startTime = this.now() - pos * this.beatMs;
  }

  /** Announces beats. Called from the scheduler's tick; public for tests. */
  tick() {
    if (!this.running) return;
    const b = Math.floor(this.position());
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
