// The microphone's sample rate to the 16,000 a second that the speech models need.
import { SAMPLE_RATE } from "./fbank";

/** How many of the slower rate's samples each output looks at, to either side. */
const REACH = 12;

/** Converts a stream, piece by piece (a windowed sinc, so nothing above the new range folds back as noise). */
export function resampler(from: number): (chunk: Float32Array) => Float32Array {
  if (from === SAMPLE_RATE) return (chunk) => chunk;
  const step = from / SAMPLE_RATE;
  const cutoff = Math.min(1, 1 / step) * 0.95;
  const reach = Math.ceil(REACH * Math.max(1, step));
  const weight = (d: number) => {
    if (Math.abs(d) >= reach) return 0;
    const x = Math.PI * d * cutoff;
    return (x ? Math.sin(x) / x : 1) * cutoff * (0.5 + 0.5 * Math.cos((Math.PI * d) / reach));
  };
  let kept = new Float32Array(reach);
  /** Where the next output falls in `kept`. */
  let at = reach;
  return (chunk) => {
    const all = new Float32Array(kept.length + chunk.length);
    all.set(kept);
    all.set(chunk, kept.length);
    const out: number[] = [];
    for (; at + reach < all.length; at += step) {
      let sum = 0;
      for (let i = Math.ceil(at - reach); i <= at + reach; i++) sum += all[i] * weight(i - at);
      out.push(sum);
    }
    const done = Math.max(0, Math.floor(at - reach));
    kept = all.slice(done);
    at -= done;
    return Float32Array.from(out);
  };
}
