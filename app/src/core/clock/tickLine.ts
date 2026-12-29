// Where the DAW's clock ticks fall in time. Ticks arrive a little early or late, so the tempo and
// the time of a coming bar are read from the straight line through the last couple of beats,
// never from the last tick alone.

/** Two beats of ticks: long enough to even out the jitter, short enough to follow a tempo change. */
const WINDOW = 48;
/** Fewer ticks than this say nothing about the tempo yet: the last known one is used. */
const ENOUGH = 7;
/** The tempo changed when this many ticks in a row are all early, or all late, by more than the jitter. */
const OFF_IN_A_ROW = 5;
const OFF_MS = 4;

export class TickLine {
  private points: { n: number; t: number }[] = [];
  private slope: number;
  private at0 = 0; // the line's time for tick number `last.n`
  private off = 0;

  /** `tickMs`: the tempo to assume until enough ticks have arrived. */
  constructor(tickMs: number) {
    this.slope = tickMs;
  }

  /** Ticks in a row that the line is drawn through. */
  get count() {
    return this.points.length;
  }

  get tickMs() {
    return this.slope;
  }

  /** Spread (standard deviation, ms) of the gaps between the ticks. */
  get jitterMs() {
    const gaps = this.points.slice(1).map((p, i) => p.t - this.points[i].t);
    if (!gaps.length) return 0;
    const mean = gaps.reduce((sum, g) => sum + g, 0) / gaps.length;
    return Math.sqrt(gaps.reduce((sum, g) => sum + (g - mean) ** 2, 0) / gaps.length);
  }

  /** The time of the tick `ahead` ticks after the last one. */
  timeAt(ahead: number) {
    return this.at0 + ahead * this.slope;
  }

  /** How many ticks past the last one it is at time `t`. */
  ticksSince(t: number) {
    return (t - this.at0) / this.slope;
  }

  /** The ticks stopped for a while: begin a new line, at the same tempo. */
  restart() {
    this.points = [];
    this.off = 0;
  }

  add(t: number) {
    const n = (this.points.at(-1)?.n ?? -1) + 1;
    if (this.points.length >= ENOUGH) {
      const miss = t - this.timeAt(1);
      this.off = Math.abs(miss) < OFF_MS ? 0 : Math.sign(miss) === Math.sign(this.off) ? this.off + Math.sign(miss) : Math.sign(miss);
    }
    this.points.push({ n, t });
    if (Math.abs(this.off) >= OFF_IN_A_ROW) {
      this.points = this.points.slice(-ENOUGH);
      this.off = 0;
    } else if (this.points.length > WINDOW) this.points.shift();
    this.fit();
  }

  /** Least squares through the points. */
  private fit() {
    const { points } = this;
    const last = points[points.length - 1];
    if (points.length < ENOUGH) {
      this.at0 = last.t;
      return;
    }
    const meanN = points.reduce((sum, p) => sum + p.n, 0) / points.length;
    const meanT = points.reduce((sum, p) => sum + p.t, 0) / points.length;
    let nt = 0;
    let nn = 0;
    for (const p of points) {
      nt += (p.n - meanN) * (p.t - meanT);
      nn += (p.n - meanN) ** 2;
    }
    if (nt > 0) this.slope = nt / nn;
    this.at0 = meanT + (last.n - meanN) * this.slope;
  }
}
