// What the app needs from hand tracking, and nothing about how it is done. Today the tracker
// runs on the main thread (handTracker.ts); detect() is async and answers with plain data so it
// can move to a worker, one frame in flight at a time, without changing its callers.
import type { HandReading } from "../core/signs/features";

export interface VisionService {
  readonly ready: boolean;
  /** Load the model. Throws if it can't be loaded; safe to call again. */
  load(): Promise<void>;
  /** The hands in the camera's current picture (empty when there are none). Rejects if tracking breaks. */
  detect(video: HTMLVideoElement, time: number): Promise<HandReading[]>;
  /** Drop the model after an error, so the next load() starts clean. */
  reset(): void;
}
