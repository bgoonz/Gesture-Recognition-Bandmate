// Listens for a few chosen words, such as "Kazoo", and nothing else. A small speech model scores
// every sound; the search here is pulled toward the chosen words, so a new one needs no training.
// The method is the keyword search of sherpa-onnx (Apache-2.0), for one stream.
import { BANDS, Fbank } from "./fbank";

/** The three parts of the speech model. The app runs them in a worker; tests supply their own. */
export interface SpotterModel {
  /** Frames go in this many at a time… */
  window: number;
  /** …and move on by this many. */
  hop: number;
  /** One output per 40 ms of sound. It remembers what came before. */
  encode(frames: Float32Array): Promise<Float32Array[]>;
  /** What the last two tokens lead it to expect. */
  predict(tokens: readonly [number, number]): Promise<Float32Array>;
  /** How well each token fits, for each prediction. */
  score(sound: Float32Array, predictions: readonly Float32Array[]): Promise<Float32Array[]>;
}

export interface Keyword {
  word: string;
  /** The word in the model's tokens. */
  tokens: readonly number[];
}

export interface Spotted {
  word: string;
  /** When its last sound began, in samples from the start. */
  at: number;
}

const BLANK = 0;
const UNKNOWN = 2;
const PATHS = 4;
/** Each token of a chosen word gets this much help… */
const BOOST = 2.5;
/** …but the sound itself must fit at least this well. */
const THRESHOLD = 0.1;
const SAMPLES_PER_OUTPUT = 640;

interface Path {
  /** The last two tokens. */
  last: readonly [number, number];
  /** The part of a chosen word that was heard so far. */
  heard: readonly number[];
  /** How well each token of `heard` fitted, and when. */
  fits: readonly number[];
  times: readonly number[];
  blanks: number;
  score: number;
}
const START: Path = { last: [-1, BLANK], heard: [], fits: [], times: [], blanks: 0, score: 0 };

function logSoftmax(x: Float32Array): Float32Array {
  const max = x.reduce((a, b) => Math.max(a, b), -Infinity);
  const sum = Math.log(x.reduce((a, b) => a + Math.exp(b - max), 0)) + max;
  return x.map((v) => v - sum);
}

export class Spotter {
  private readonly fbank = new Fbank();
  private frames: Float32Array[] = [];
  private paths: Path[] = [START];
  private outputs = 0;
  private readonly predictions = new Map<string, Promise<Float32Array>>();

  constructor(
    private readonly model: SpotterModel,
    private readonly keywords: readonly Keyword[],
  ) {}

  async accept(samples: Float32Array): Promise<Spotted[]> {
    this.frames.push(...this.fbank.accept(samples));
    const spotted: Spotted[] = [];
    const { window, hop } = this.model;
    while (this.frames.length >= window) {
      const input = new Float32Array(window * BANDS);
      this.frames.slice(0, window).forEach((f, i) => input.set(f, i * BANDS));
      this.frames.splice(0, hop);
      for (const sound of await this.model.encode(input)) {
        const hit = await this.step(sound);
        if (hit) spotted.push(hit);
        this.outputs++;
      }
    }
    return spotted;
  }

  private predict(last: Path["last"]) {
    const key = last.join();
    let p = this.predictions.get(key);
    if (!p) {
      if (this.predictions.size > 2000) this.predictions.clear();
      this.predictions.set(key, (p = this.model.predict(last)));
    }
    return p;
  }

  private async step(sound: Float32Array): Promise<Spotted | null> {
    const scores = (await this.model.score(sound, await Promise.all(this.paths.map((p) => this.predict(p.last))))).map(logSoftmax);
    const best: { path: Path; token: number; fit: number; score: number }[] = [];
    this.paths.forEach((path, i) =>
      scores[i].forEach((fit, token) => {
        const score = path.score + fit;
        if (best.length === PATHS && score <= best[PATHS - 1].score) return;
        best.splice(best.findIndex((b) => b.score < score) >>> 0, 0, { path, token, fit, score });
        best.length = Math.min(best.length, PATHS);
      }),
    );

    const next = new Map<string, Path>();
    for (const { path, token, fit, score } of best) {
      const to = token === BLANK || token === UNKNOWN ? { ...path, blanks: path.blanks + 1, score } : this.hear(path, token, Math.exp(fit), score);
      const key = [...to.last, "|", ...to.heard].join();
      const same = next.get(key);
      // The same words by another route: together they are more likely.
      next.set(key, same ? { ...(same.score >= to.score ? same : to), score: Math.max(same.score, to.score) + Math.log1p(Math.exp(-Math.abs(same.score - to.score))) } : to);
    }
    this.paths = [...next.values()];

    const top = this.paths.reduce((a, b) => (b.score > a.score ? b : a));
    const word = this.keywords.find((k) => endsWith(top.heard, k.tokens));
    if (!word || top.blanks < 2) return null;
    const n = word.tokens.length;
    if (top.fits.slice(-n).reduce((a, b) => a + b, 0) / n < THRESHOLD) return null;
    this.paths = [START];
    return { word: word.word, at: top.times[top.times.length - 1] * SAMPLES_PER_OUTPUT };
  }

  private hear(path: Path, token: number, fit: number, score: number): Path {
    let heard = [...path.heard, token];
    while (heard.length && !this.keywords.some((k) => heard.every((t, i) => t === k.tokens[i]))) heard = heard.slice(1);
    const n = heard.length;
    return {
      last: n ? [path.last[1], token] : START.last,
      heard,
      fits: n ? [...path.fits, fit].slice(-n) : [],
      times: n ? [...path.times, this.outputs].slice(-n) : [],
      blanks: 0,
      score: score + BOOST * (n - path.heard.length),
    };
  }
}

/** The same word heard by both within this time is one word. */
const ONE_WORD = 8000;

/**
 * Two spotters on the same sound. A model looks at blocks of 320 ms, and a word that falls badly
 * across them can be missed; the second one's blocks lie halfway between the first one's.
 */
export class SpotterPair {
  private readonly pair: { spotter: Spotter; late: number }[];
  private readonly heard = new Map<string, number>();
  private started = false;

  constructor(open: () => SpotterModel, keywords: readonly Keyword[]) {
    this.pair = [0, 2560].map((late) => ({ spotter: new Spotter(open(), keywords), late }));
  }

  async accept(samples: Float32Array): Promise<Spotted[]> {
    const spotted: Spotted[] = [];
    for (const { spotter, late } of this.pair) {
      if (!this.started && late) await spotter.accept(new Float32Array(late));
      for (const { word, at } of await spotter.accept(samples)) spotted.push({ word, at: at - late });
    }
    this.started = true;
    return spotted
      .sort((a, b) => a.at - b.at)
      .filter(({ word, at }) => {
        const same = Math.abs(at - (this.heard.get(word) ?? -Infinity)) < ONE_WORD;
        if (!same) this.heard.set(word, at);
        return !same;
      });
  }
}

const endsWith = (heard: readonly number[], tokens: readonly number[]) => heard.length >= tokens.length && tokens.every((t, i) => t === heard[heard.length - tokens.length + i]);
