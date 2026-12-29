import { describe, expect, it } from "vitest";
import { BANDS, Fbank, SAMPLE_RATE } from "./fbank";
import { resampler } from "./resample";

const tone = (hz: number, rate: number, seconds: number) => Float32Array.from({ length: rate * seconds }, (_, i) => Math.sin((2 * Math.PI * hz * i) / rate) / 2);
const loudest = (x: Float32Array) => x.indexOf(Math.max(...x));

describe("sound to frames", () => {
  it("gives 80 bands every 10 ms, the loudest where the tone is", () => {
    const [low, high] = [300, 3000].map((hz) => new Fbank().accept(tone(hz, SAMPLE_RATE, 1)));
    expect(low.length).toBeGreaterThanOrEqual(98);
    expect(low[50]).toHaveLength(BANDS);
    expect(loudest(low[50])).toBeLessThan(loudest(high[50]));
  });

  it("gives the same frames however the sound is cut up", () => {
    const sound = tone(440, SAMPLE_RATE, 0.5);
    const whole = new Fbank().accept(sound);
    const pieces = new Fbank();
    const cut = [0, 37, 1637, 1800, 5000, 8000].flatMap((from, i, at) => pieces.accept(sound.subarray(from, at[i + 1])));
    expect(cut).toEqual(whole);
  });
});

describe("changing the sample rate", () => {
  const rms = (x: Float32Array) => Math.sqrt(x.reduce((a, b) => a + b * b, 0) / x.length);

  it.each([48_000, 44_100])("keeps speech from %i Hz and removes what 16 kHz can't hold", (rate) => {
    const kept = resampler(rate)(tone(1000, rate, 1));
    expect(Math.abs(kept.length - SAMPLE_RATE)).toBeLessThan(40);
    expect(rms(kept.subarray(500))).toBeCloseTo(0.354, 2);
    expect(rms(resampler(rate)(tone(12_000, rate, 1)).subarray(500))).toBeLessThan(0.005);
  });

  it("makes no seams between pieces", () => {
    const sound = tone(700, 44_100, 1);
    const whole = resampler(44_100)(sound);
    const convert = resampler(44_100);
    const pieces = Array.from({ length: 10 }, (_, i) => [...convert(sound.subarray(i * 4410, (i + 1) * 4410))]).flat();
    expect(pieces).toHaveLength(whole.length);
    pieces.forEach((x, i) => expect(x).toBeCloseTo(whole[i], 5));
  });
});
