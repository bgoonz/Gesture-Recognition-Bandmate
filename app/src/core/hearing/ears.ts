// Kazoo's own hearing, on this computer. A tiny model waits for the name; only what follows it is
// turned into words. What comes out reads like a browser's speech recognition ("kazoo", "kazoo
// bring in", "kazoo bring in the congas."), so core/ai/wake.ts doesn't know the difference.
import { SAMPLE_RATE } from "./fbank";
import type { Spotted } from "./spotter";

export const NAME = "kazoo";
export const STOP = "stop";

interface Deps {
  /** The names and stops in the next bit of sound. */
  spot: (samples: Float32Array) => Promise<Spotted[]>;
  transcribe: (samples: Float32Array) => Promise<string>;
  /** The words so far; `isFinal` once nothing more came. */
  onHeard: (text: string, isFinal: boolean) => void;
}

const samples = (ms: number) => (ms / 1000) * SAMPLE_RATE;
/** How much sound to remember from before the name was recognized. */
const MEMORY = samples(2000);
/** Look for more words this often. */
const PASS = samples(250);
/** Words that stay the same this long are all there is. */
const SETTLED = samples(700);
/** After the name alone, wait this long before settling on just that. */
const ALONE = samples(1200);
const LONGEST = samples(10_000);
/** "Stop" belongs to the name when it follows within this time. */
const STOP_AFTER = samples(1500);
/** The end of the name that is still in the sound after it. */
const REST_OF_NAME = /^\W*(?:(?:a|the|ka|ca)\W+)?(?:[kcg]a)?[zs]oo+\b\W*/i;
/** What the model makes of breath and drums. */
const NOTHING = /^\W*(?:you|uh+|um+|oh|hm+|the|a)?\W*$/i;

interface Utterance {
  /** Whether it began with the name. */
  named: boolean;
  from: number;
  text: string;
  changedAt: number;
  passedAt: number;
  stop: boolean;
}

export class Ears {
  private memory = new Float32Array(0);
  /** Samples heard in all. */
  private now = 0;
  private stopAt = -Infinity;
  private current: Utterance | null = null;

  constructor(private readonly d: Deps) {}

  /** `attentive`: words count without the name (push to talk, or Kazoo just asked something). */
  async accept(chunk: Float32Array, attentive: boolean) {
    this.remember(chunk);
    for (const { word, at } of await this.d.spot(chunk)) {
      if (word === NAME) this.begin(true, at);
      else this.stopAt = at;
      // The stop can be recognized before the name in front of it.
      if (this.current && !this.current.stop && this.stopAt > this.current.from && this.stopAt - this.current.from < STOP_AFTER) {
        this.current.stop = true;
        this.current.passedAt = -Infinity; // look right away
      }
    }
    if (!this.current && attentive) this.begin(false, this.now - chunk.length);
    const u = this.current;
    if (!u) return;
    if (!attentive && !u.named && !u.text) this.current = null; // K was let go
    else if (this.now - u.passedAt >= PASS) await this.pass(u);
  }

  private remember(chunk: Float32Array) {
    const keep = Math.max(MEMORY, this.current ? this.now - this.current.from : 0);
    const old = this.memory.subarray(Math.max(0, this.memory.length - keep));
    const memory = new Float32Array(old.length + chunk.length);
    memory.set(old);
    memory.set(chunk, old.length);
    this.memory = memory;
    this.now += chunk.length;
  }

  private begin(named: boolean, from: number) {
    this.current = { named, from, text: "", changedAt: this.now, passedAt: named ? this.now : -Infinity, stop: false };
    if (named) this.d.onHeard(NAME, false);
  }

  private async pass(u: Utterance) {
    u.passedAt = this.now;
    const heard = await this.d.transcribe(this.memory.slice(Math.max(0, this.memory.length - (this.now - u.from))));
    let text = u.named ? heard.replace(REST_OF_NAME, "") : heard;
    // The small model is surer of a short "stop" than the big one, which makes "up" of it.
    if (u.stop && text.split(/\s+/).length < 2) text = STOP;
    else if (NOTHING.test(text)) text = "";
    if (text !== u.text) {
      u.text = text;
      u.changedAt = this.now;
      if (text) this.d.onHeard(this.said(u), false);
    }
    const quiet = this.now - u.changedAt;
    if (u.text ? quiet >= SETTLED || this.now - u.from >= LONGEST : u.named && quiet >= ALONE) {
      this.current = null;
      this.d.onHeard(this.said(u), true);
    } else if (!u.text && !u.named) u.from = Math.max(u.from, this.now - samples(1000)); // nothing yet: don't collect silence
  }

  private said = (u: Utterance) => [u.named ? NAME : "", u.text].filter(Boolean).join(" ");
}
