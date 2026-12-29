// Turns a few seconds of sound into words with the Moonshine speech model: word piece by word
// piece, each time the likeliest one.
import { SAMPLE_RATE } from "./fbank";

export interface TranscriberModel {
  /** Starts on a new piece of sound. */
  listen(samples: Float32Array): Promise<void>;
  /** How likely each token is after `token`. */
  next(token: number): Promise<Float32Array>;
}

const START = 1;
const END = 2;
const MAX_TOKENS_PER_SECOND = 7;
/** Below this there is only silence, for which the model makes words up. */
const SILENCE_RMS = 0.002;

export const loudness = (samples: Float32Array) => Math.sqrt(samples.reduce((sum, x) => sum + x * x, 0) / Math.max(1, samples.length));

export class Transcriber {
  constructor(
    private readonly model: TranscriberModel,
    /** The bytes of each token, as the model's list gives them. */
    private readonly tokens: readonly Uint8Array[],
  ) {}

  async transcribe(samples: Float32Array): Promise<string> {
    if (samples.length < SAMPLE_RATE / 4 || loudness(samples) < SILENCE_RMS) return "";
    await this.model.listen(samples);
    const most = Math.ceil((samples.length / SAMPLE_RATE) * MAX_TOKENS_PER_SECOND);
    const said: number[] = [];
    let token = START;
    while (said.length < most) {
      const scores = await this.model.next(token);
      token = scores.reduce((best, x, i) => (x > scores[best] ? i : best), 0);
      if (token === END) break;
      said.push(token);
    }
    return this.text(said);
  }

  private text(said: readonly number[]): string {
    const bytes = said.flatMap((t) => [...(this.tokens[t] ?? [])]);
    return new TextDecoder().decode(Uint8Array.from(bytes)).replaceAll("▁", " ").replace(/<[^>]*>/g, "").trim();
  }
}

/** The model's list: one token a line, in base64, then its number. */
export function readTokens(list: string): Uint8Array[] {
  const tokens: Uint8Array[] = [];
  for (const line of list.split("\n")) {
    const [text, id] = line.trim().split(/\s+/);
    if (id !== undefined) tokens[Number(id)] = Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
  }
  return tokens;
}
