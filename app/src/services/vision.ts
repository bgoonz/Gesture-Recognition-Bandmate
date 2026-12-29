// What the app needs from hand tracking, and nothing about how it is done. It runs in a worker
// (workerHandTracker.ts), or on the page where that isn't possible (handTracker.ts).
// Ask for one picture at a time.
import type { HandReading } from "../core/signs/features";

export interface VisionService {
  readonly ready: boolean;
  /** Where it runs, such as "GPU, own thread"; empty until loaded. */
  readonly runsOn: string;
  /** Load the model. Throws if it can't be loaded; safe to call again. */
  load(): Promise<void>;
  /** The hands in the camera's current picture (empty when there are none). Rejects if tracking breaks. */
  detect(video: HTMLVideoElement, time: number): Promise<HandReading[]>;
  /** Drop the model after an error, so the next load() starts clean. */
  reset(): void;
}
