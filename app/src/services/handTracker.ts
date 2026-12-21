// MediaPipe hand landmarks. Files come from public/ (fetched at install, so it works offline
// at a gig) and fall back to the CDN if they are missing.
import { FilesetResolver, HandLandmarker } from "@mediapipe/tasks-vision";
import type { HandReading } from "../core/signs/features";
import type { VisionService } from "./vision";

const LOCAL_WASM = `${import.meta.env.BASE_URL}mediapipe/wasm`;
const CDN_WASM = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.5.0/wasm";
const LOCAL_MODEL = `${import.meta.env.BASE_URL}models/hand_landmarker.task`;
const CDN_MODEL = "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task";

async function reachable(url: string) {
  try {
    return (await fetch(url, { method: "HEAD" })).ok;
  } catch {
    return false;
  }
}

export class HandTracker implements VisionService {
  private landmarker: HandLandmarker | null = null;

  get ready() {
    return !!this.landmarker;
  }

  /** Loads the model (GPU, falling back to CPU). Throws if neither local files nor the internet work. */
  async load() {
    if (this.landmarker) return;
    const local = await reachable(`${LOCAL_WASM}/vision_wasm_internal.wasm`);
    const fileset = await FilesetResolver.forVisionTasks(local ? LOCAL_WASM : CDN_WASM);
    const modelAssetPath = (await reachable(LOCAL_MODEL)) ? LOCAL_MODEL : CDN_MODEL;
    const make = (delegate: "GPU" | "CPU") =>
      HandLandmarker.createFromOptions(fileset, {
        baseOptions: { modelAssetPath, delegate },
        runningMode: "VIDEO",
        numHands: 2,
        minHandDetectionConfidence: 0.6,
        minHandPresenceConfidence: 0.6,
        minTrackingConfidence: 0.5,
      });
    try {
      this.landmarker = await make("GPU");
    } catch {
      this.landmarker = await make("CPU");
    }
  }

  async detect(video: HTMLVideoElement, time: number): Promise<HandReading[]> {
    const result = this.landmarker?.detectForVideo(video, time);
    return (result?.landmarks ?? []).map((lm, i) => ({ lm, handedness: result?.handedness[i]?.[0]?.categoryName ?? "Right" }));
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
