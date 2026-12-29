// Splits sound into six bands and follows how loud each one is, one value per block of samples.
// Runs inside the audio worklet (services/drumListener.worklet.ts), so it allocates nothing per block.

/** Edges of the bands in Hz: thump, body, knock, crack, sizzle, air. */
const EDGES: readonly [number, number][] = [[60, 200], [200, 600], [600, 1500], [1500, 3500], [3500, 7500], [7500, 16000]];
export const BANDS = EDGES.length;
/** Samples per value: one audio worklet block, under 3 ms. */
export const BLOCK = 128;
/** How fast a band's level falls after a peak, so that one swing of a low note isn't read as many hits. */
const HOLD_MS = [14, 8, 5, 4, 4, 4];

/** A second-order Butterworth filter. */
class Biquad {
  private x1 = 0;
  private x2 = 0;
  private y1 = 0;
  private y2 = 0;
  private readonly b0: number;
  private readonly b1: number;
  private readonly a1: number;
  private readonly a2: number;

  constructor(type: "low" | "high", hz: number, rate: number) {
    const w = (2 * Math.PI * Math.min(hz, rate * 0.45)) / rate;
    const cos = Math.cos(w);
    const alpha = Math.sin(w) / Math.SQRT2;
    const a0 = 1 + alpha;
    this.b1 = (type === "low" ? 1 - cos : -(1 + cos)) / a0;
    this.b0 = Math.abs(this.b1) / 2;
    this.a1 = (-2 * cos) / a0;
    this.a2 = (1 - alpha) / a0;
  }

  next(x: number) {
    const y = this.b0 * (x + this.x2) + this.b1 * this.x1 - this.a1 * this.y1 - this.a2 * this.y2;
    this.x2 = this.x1;
    this.x1 = x;
    this.y2 = this.y1;
    this.y1 = y;
    return y;
  }
}

export class BandLevels {
  /** The level (mean square) of each band after the latest block. */
  readonly levels = new Float32Array(BANDS);
  private readonly filters: [Biquad, Biquad][];
  private readonly fall: number[];

  constructor(rate: number) {
    this.filters = EDGES.map(([low, high]) => [new Biquad("high", low, rate), new Biquad("low", high, rate)]);
    this.fall = HOLD_MS.map((ms) => Math.exp((-BLOCK / rate) * (1000 / ms)));
  }

  /** `samples`: one block, or undefined for silence. */
  update(samples: Float32Array | undefined) {
    for (let b = 0; b < BANDS; b++) {
      const [high, low] = this.filters[b];
      let sum = 0;
      for (let i = 0; i < BLOCK; i++) {
        const y = low.next(high.next(samples ? samples[i] : 0));
        sum += y * y;
      }
      this.levels[b] = Math.max(sum / BLOCK, this.levels[b] * this.fall[b]);
    }
  }
}

export const toDb = (power: number) => 10 * Math.log10(power + 1e-12);
export const fromDb = (db: number) => 10 ** (db / 10);
export const median = (xs: readonly number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length ? (s[(s.length - 1) >> 1] + s[s.length >> 1]) / 2 : 0;
};
