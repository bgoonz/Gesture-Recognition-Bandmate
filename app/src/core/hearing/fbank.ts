// Sound to the spectrum frames the wake-word model was trained on: 80 log mel bands, 25 ms wide,
// every 10 ms (Kaldi's "fbank"). Works on a stream: feed it samples as they arrive.

export const SAMPLE_RATE = 16_000;
export const BANDS = 80;
const SHIFT = 160;
const WIDTH = 400;
const FFT = 512;
const LOW_HZ = 20;
const HIGH_HZ = SAMPLE_RATE / 2 - 400;
const PRE_EMPHASIS = 0.97;
const FLOOR = 1.1920929e-7;

const mel = (hz: number) => 1127 * Math.log(1 + hz / 700);
const WINDOW = Float64Array.from({ length: WIDTH }, (_, i) => (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (WIDTH - 1))) ** 0.85);

/** For each band: the first bin of the spectrum it covers, and how much of each. */
const FILTERS = Array.from({ length: BANDS }, (_, band) => {
  const step = (mel(HIGH_HZ) - mel(LOW_HZ)) / (BANDS + 1);
  const left = mel(LOW_HZ) + band * step;
  const weights: number[] = [];
  let first = 0;
  for (let bin = 0; bin < FFT / 2; bin++) {
    const m = mel((bin * SAMPLE_RATE) / FFT);
    if (m <= left || m >= left + 2 * step) continue;
    if (!weights.length) first = bin;
    weights.push(m <= left + step ? (m - left) / step : (left + 2 * step - m) / step);
  }
  return { first, weights };
});

/** The power of each frequency in `re`, in place (radix-2 FFT). `im` is working space. */
function powerSpectrum(re: Float64Array, im: Float64Array) {
  im.fill(0);
  for (let i = 1, j = 0; i < FFT; i++) {
    let bit = FFT >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) [re[i], re[j]] = [re[j], re[i]];
  }
  for (let size = 2; size <= FFT; size <<= 1) {
    const half = size / 2;
    for (let k = 0; k < half; k++) {
      const angle = (-2 * Math.PI * k) / size;
      const [c, s] = [Math.cos(angle), Math.sin(angle)];
      for (let a = k; a < FFT; a += size) {
        const b = a + half;
        const [x, y] = [re[b] * c - im[b] * s, re[b] * s + im[b] * c];
        re[b] = re[a] - x;
        im[b] = im[a] - y;
        re[a] += x;
        im[a] += y;
      }
    }
  }
  for (let i = 0; i < FFT / 2; i++) re[i] = re[i] * re[i] + im[i] * im[i];
}

export class Fbank {
  private samples = new Float32Array(0);
  /** Where `samples` starts, counted from the beginning of the sound. */
  private offset = 0;
  private frame = 0;
  private readonly re = new Float64Array(FFT);
  private readonly im = new Float64Array(FFT);

  /** The frames that are complete now. */
  accept(chunk: Float32Array): Float32Array[] {
    const start = Math.max(0, this.frameStart());
    const kept = this.samples.subarray(Math.max(0, start - this.offset));
    this.offset += this.samples.length - kept.length;
    const joined = new Float32Array(kept.length + chunk.length);
    joined.set(kept);
    joined.set(chunk, kept.length);
    this.samples = joined;

    const frames: Float32Array[] = [];
    while (this.frameStart() + WIDTH <= this.offset + this.samples.length) {
      frames.push(this.compute(this.frameStart()));
      this.frame++;
    }
    return frames;
  }

  /** Frames are centred on their 10 ms, so the first one starts before the sound does. */
  private frameStart() {
    return this.frame * SHIFT + SHIFT / 2 - WIDTH / 2;
  }

  private compute(start: number): Float32Array {
    const { re, im } = this;
    re.fill(0);
    let mean = 0;
    for (let i = 0; i < WIDTH; i++) {
      const at = start + i;
      re[i] = this.samples[(at < 0 ? -at - 1 : at) - this.offset]; // mirrored before the beginning
      mean += re[i] / WIDTH;
    }
    for (let i = WIDTH - 1; i >= 0; i--) re[i] = (re[i] - mean - PRE_EMPHASIS * (re[Math.max(0, i - 1)] - mean)) * WINDOW[i];
    powerSpectrum(re, im);
    return Float32Array.from(FILTERS, ({ first, weights }) => Math.log(Math.max(FLOOR, weights.reduce((sum, w, i) => sum + w * re[first + i], 0))));
  }
}
