// Loads MediaPipe's hand landmark model, on the page or in a worker. The files come from public/
// (fetched at install, so it works offline at a gig), or from the internet if they are missing.
import { FilesetResolver, HandLandmarker, type HandLandmarkerResult } from "@mediapipe/tasks-vision";
import type { HandReading } from "../core/signs/features";

const CDN_WASM = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.5.0/wasm";
const CDN_MODEL = "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task";

async function reachable(url: string) {
  try {
    return (await fetch(url, { method: "HEAD" })).ok;
  } catch {
    return false;
  }
}

/** The first picture takes seconds on a busy computer, while the graphics card prepares. Look at an empty one while still loading, so no sign is missed later. */
function warmUp(landmarker: HandLandmarker) {
  const blank = new OffscreenCanvas(320, 180);
  blank.getContext("2d");
  landmarker.detectForVideo(blank, 0);
}

/** A canvas on the page, for windows that can't do 3D graphics on one off it (the installed app on Linux). Otherwise MediaPipe makes its own. */
function canvasOnPage() {
  const canvas = new OffscreenCanvas(1, 1).getContext("webgl2") ? undefined : document.createElement("canvas");
  return canvas && { canvas };
}

export interface LoadedLandmarker {
  landmarker: HandLandmarker;
  /** The graphics card, or the processor when that failed. */
  delegate: "GPU" | "CPU";
}

/** The model, on the graphics card or else the CPU. `site` is the app's own address, ending in a slash. Throws if neither the local files nor the internet work. */
export async function loadLandmarker(site: string, where: "page" | "worker"): Promise<LoadedLandmarker> {
  const inWorker = where === "worker"; // a module worker needs the module build of the runtime
  const localWasm = `${site}mediapipe/wasm`;
  const localModel = `${site}models/hand_landmarker.task`;
  const local = await reachable(`${localWasm}/vision_wasm_${inWorker ? "module_" : ""}internal.wasm`);
  const fileset = await FilesetResolver.forVisionTasks(local ? localWasm : CDN_WASM, inWorker);
  const modelAssetPath = (await reachable(localModel)) ? localModel : CDN_MODEL;
  const make = async (delegate: "GPU" | "CPU") => {
    const landmarker = await HandLandmarker.createFromOptions(fileset, {
      baseOptions: { modelAssetPath, delegate },
      ...(!inWorker && canvasOnPage()),
      runningMode: "VIDEO",
      numHands: 2,
      minHandDetectionConfidence: 0.6,
      minHandPresenceConfidence: 0.6,
      minTrackingConfidence: 0.5,
    });
    warmUp(landmarker);
    return { landmarker, delegate };
  };
  try {
    return await make("GPU");
  } catch {
    return make("CPU");
  }
}

export const readingsOf = (r: HandLandmarkerResult): HandReading[] => r.landmarks.map((lm, i) => ({ lm, handedness: r.handedness[i]?.[0]?.categoryName ?? "Right" }));
