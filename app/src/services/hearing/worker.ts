// Runs Kazoo's own hearing off the main thread, so that it never holds up the music or the picture.
import * as ort from "onnxruntime-web/wasm";
import runtime from "onnxruntime-web/ort-wasm-simd-threaded.wasm?url";
import { Ears } from "../../core/hearing/ears";
import { SpotterPair } from "../../core/hearing/spotter";
import { Transcriber } from "../../core/hearing/transcriber";
import { readFile } from "./files";
import { loadSpotter, loadTranscriber } from "./models";

export type ToWorker = { type: "listen" } | { type: "sound"; samples: Float32Array; attentive: boolean };
export type FromWorker = { type: "ready" } | { type: "failed"; message: string } | { type: "heard"; text: string; isFinal: boolean };

ort.env.wasm.numThreads = 1; // more would need special headers from the web host
ort.env.wasm.wasmPaths = { wasm: runtime };

const tell = (m: FromWorker) => postMessage(m);

async function load() {
  const [name, words] = await Promise.all([loadSpotter(readFile), loadTranscriber(readFile)]);
  const transcriber = new Transcriber(words.model, words.tokens);
  await transcriber.transcribe(Float32Array.from({ length: 16_000 }, (_, i) => Math.sin(i / 5) / 10)); // the first run is slow: not on stage
  return { name, transcriber };
}
const loading = load();
loading.then(() => tell({ type: "ready" }), (e: Error) => tell({ type: "failed", message: e.message }));

let ears: Ears | null = null;
let waiting: Extract<ToWorker, { type: "sound" }>[] = [];
let busy = false;

/** Everything that came in meanwhile is heard in one go, so a slow computer catches up. */
async function hear() {
  if (busy) return;
  busy = true;
  try {
    while (ears && waiting.length) {
      const some = waiting;
      waiting = [];
      const samples = new Float32Array(some.reduce((n, m) => n + m.samples.length, 0));
      some.reduce((at, m) => (samples.set(m.samples, at), at + m.samples.length), 0);
      await ears.accept(samples, some[some.length - 1].attentive);
    }
  } catch (e) {
    ears = null;
    tell({ type: "failed", message: (e as Error).message });
  } finally {
    busy = false;
  }
}

onmessage = async ({ data }: MessageEvent<ToWorker>) => {
  if (data.type === "sound") {
    waiting.push(data);
    void hear();
    return;
  }
  const { name, transcriber } = await loading;
  waiting = [];
  const spotter = new SpotterPair(name.open, name.keywords);
  ears = new Ears({ spot: (s) => spotter.accept(s), transcribe: (s) => transcriber.transcribe(s), onHeard: (text, isFinal) => tell({ type: "heard", text, isFinal }) });
};
