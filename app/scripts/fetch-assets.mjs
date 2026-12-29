// Puts the hand-tracking files in public/ so the app needs no internet at a gig:
// the MediaPipe wasm runtime (copied from node_modules) and the hand landmark model
// (downloaded once from Google), and the Salamander grand piano samples the browser synth plays
// (downloaded once from tonejs.github.io). If a download fails, the app falls back to the CDN for
// the hand files, and to its electric piano sound for the keys. On a build server (CI is set, as on
// Cloudflare Pages) a failed download fails the build instead, so the last good site stays online.
import { copyFile, mkdir, readdir, stat, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { fetchHearing } from "./fetch-hearing.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const MODEL_URL = "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task";

const strict = !!process.env.CI;
const failed = (what, error, fallback) => {
  if (strict) throw new Error(`fetch-assets: could not download ${what}`, { cause: error });
  console.warn(`fetch-assets: could not download ${what} (${error.message}); ${fallback}`);
};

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
    failed("the hand model", e, "the app will load it from the internet instead.");
  }
}

// Same notes as PIANO_SAMPLES in src/services/browserSynth.ts ("#" is "s" in the file names).
const PIANO_NOTES = ["A0", "C1", "Ds1", "Fs1", "A1", "C2", "Ds2", "Fs2", "A2", "C3", "Ds3", "Fs3", "A3", "C4", "Ds4", "Fs4", "A4", "C5", "Ds5", "Fs5", "A5", "C6", "Ds6", "Fs6", "A6"];
const pianoDir = join(root, "public/samples/salamander");
await mkdir(pianoDir, { recursive: true });
const missing = (await Promise.all(PIANO_NOTES.map(async (n) => ((await exists(join(pianoDir, `${n}.mp3`))) ? null : n)))).filter(Boolean);
if (missing.length) {
  try {
    await Promise.all(
      missing.map(async (n) => {
        const res = await fetch(`https://tonejs.github.io/audio/salamander/${n}.mp3`);
        if (!res.ok) throw new Error(`${n}: HTTP ${res.status}`);
        await writeFile(join(pianoDir, `${n}.mp3`), Buffer.from(await res.arrayBuffer()));
      }),
    );
    console.log(`fetch-assets: downloaded ${missing.length} piano samples`);
  } catch (e) {
    failed("the piano samples", e, "the keys will use the electric piano sound.");
  }
}

// Kazoo's own hearing is an option that is off by default, so a failed download never fails a build:
// choosing it then says that its files are missing.
try {
  if (await fetchHearing(join(root, "public"))) console.log("fetch-assets: downloaded the speech models");
} catch (e) {
  console.warn(`fetch-assets: could not download the speech models (${e.message}); Kazoo's own hearing can't be turned on.`);
}
