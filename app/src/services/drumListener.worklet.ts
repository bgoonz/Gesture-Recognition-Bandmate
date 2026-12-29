// Runs in the browser's audio thread: turns the microphone into hits. The sound itself never
// leaves this thread; only loudness numbers and hits do. Input 0 is the microphone, input 1 the
// app's own sound.
import { BandLevels, BLOCK, toDb } from "../core/drummer/bands";
import type { Echo } from "../core/drummer/echo";
import { HitDetector, type Hit } from "../core/drummer/hitDetector";

declare const currentTime: number;
declare const sampleRate: number;
declare function registerProcessor(name: string, processor: unknown): void;
declare class AudioWorkletProcessor {
  readonly port: MessagePort;
}

export type ToListener = { type: "echo"; echo: Echo } | { type: "min level"; level: number } | { type: "capture"; on: boolean };
/** Times are in seconds of audio. */
export type FromListener =
  | { type: "alive"; time: number; level: number }
  | { type: "hit"; hit: Hit }
  | { type: "levels"; time: number; mic: Float32Array; own: Float32Array };

/** How often it says that it is alive, in blocks: about 50 times a second. */
const ALIVE_EVERY = 8;

class DrumListener extends AudioWorkletProcessor {
  private readonly mic = new BandLevels(sampleRate);
  private readonly own = new BandLevels(sampleRate);
  private readonly detector = new HitDetector(sampleRate);
  private capturing = false;
  private started: number | null = null;
  private blocks = 0;
  private loudest = 0;

  constructor() {
    super();
    this.port.onmessage = ({ data }: MessageEvent<ToListener>) => {
      if (data.type === "echo") this.detector.setEcho(data.echo);
      else if (data.type === "min level") this.detector.minLevel = data.level;
      else this.capturing = data.on;
    };
  }

  private post(message: FromListener) {
    this.port.postMessage(message);
  }

  process(inputs: Float32Array[][]): boolean {
    this.started ??= currentTime;
    this.mic.update(inputs[0]?.[0]);
    this.own.update(inputs[1]?.[0]);
    const hit = this.detector.update(this.mic.levels, this.own.levels);
    if (hit) this.post({ type: "hit", hit: { ...hit, time: this.started + hit.time } });
    if (this.capturing) this.post({ type: "levels", time: currentTime, mic: this.mic.levels, own: this.own.levels });
    this.loudest = Math.max(this.loudest, this.mic.levels.reduce((a, b) => a + b, 0));
    if (++this.blocks % ALIVE_EVERY === 0) {
      this.post({ type: "alive", time: currentTime + BLOCK / sampleRate, level: toDb(this.loudest) });
      this.loudest = 0;
    }
    return true;
  }
}

registerProcessor("drum-listener", DrumListener);
