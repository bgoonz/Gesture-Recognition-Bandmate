// Hand tracking in a thread of its own, so that looking at a camera picture never holds up the
// music or the page. One request at a time, each answered once (see workerHandTracker.ts).
import type { HandLandmarker } from "@mediapipe/tasks-vision";
import type { HandReading } from "../core/signs/features";
import { loadLandmarker, readingsOf } from "./landmarker";

export type VisionRequest = { type: "load"; site: string } | { type: "detect"; picture: ImageBitmap; time: number };
export type VisionAnswer = { ok: true; hands: HandReading[]; delegate?: string } | { ok: false; error: string };

let landmarker: HandLandmarker | null = null;
let delegate = "";

async function answer(m: VisionRequest): Promise<HandReading[]> {
  if (m.type === "load") {
    ({ landmarker, delegate } = await loadLandmarker(m.site, "worker"));
    return [];
  }
  try {
    if (!landmarker) throw new Error("hand tracking isn't loaded");
    return readingsOf(landmarker.detectForVideo(m.picture, m.time));
  } finally {
    m.picture.close();
  }
}

self.addEventListener("message", (e: MessageEvent<VisionRequest>) => {
  const reply = (a: VisionAnswer) => self.postMessage(a);
  answer(e.data).then(
    (hands) => reply({ ok: true, hands, delegate }),
    (error: unknown) => reply({ ok: false, error: error instanceof Error ? error.message : String(error) }),
  );
});
