// Hand tracking on the page itself. It holds up everything else while it looks at a picture, so it
// is only used where the worker can't run (workerHandTracker.ts).
import type { HandLandmarker } from "@mediapipe/tasks-vision";
import type { HandReading } from "../core/signs/features";
import { loadLandmarker, readingsOf } from "./landmarker";
import type { VisionService } from "./vision";

export class HandTracker implements VisionService {
  private landmarker: HandLandmarker | null = null;

  get ready() {
    return !!this.landmarker;
  }

  async load() {
    this.landmarker ??= await loadLandmarker(import.meta.env.BASE_URL, "page");
  }

  async detect(video: HTMLVideoElement, time: number): Promise<HandReading[]> {
    return this.landmarker ? readingsOf(this.landmarker.detectForVideo(video, time)) : [];
  }

  /** Drop the model after an error, so the next load() starts clean. */
  reset() {
    try {
      this.landmarker?.close();
    } catch {
      /* already broken */
    }
    this.landmarker = null;
  }
}
