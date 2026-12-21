// Puts the hand-tracking files in public/ so the app needs no internet at a gig:
// the MediaPipe wasm runtime (copied from node_modules) and the hand landmark model
// (downloaded once from Google). If this fails, the app falls back to loading them from the CDN.
import { copyFile, mkdir, readdir, stat, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const MODEL_URL = "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task";

const exists = (p) => stat(p).then(() => true, () => false);

const wasmSrc = join(root, "node_modules/@mediapipe/tasks-vision/wasm");
const wasmDst = join(root, "public/mediapipe/wasm");
await mkdir(wasmDst, { recursive: true });
for (const f of await readdir(wasmSrc)) {
  if (f.startsWith("vision_") && !(await exists(join(wasmDst, f)))) await copyFile(join(wasmSrc, f), join(wasmDst, f));
}

const model = join(root, "public/models/hand_landmarker.task");
if (!(await exists(model))) {
  await mkdir(dirname(model), { recursive: true });
  try {
    const res = await fetch(MODEL_URL);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    await writeFile(model, Buffer.from(await res.arrayBuffer()));
    console.log("fetch-assets: downloaded the hand model");
  } catch (e) {
    console.warn(`fetch-assets: could not download the hand model (${e.message}); the app will load it from the internet instead.`);
  }
}
