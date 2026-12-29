// The two speech models behind Kazoo's own hearing, run by ONNX Runtime (WebAssembly).
import * as ort from "onnxruntime-web/wasm";
import { BANDS } from "../../core/hearing/fbank";
import type { Keyword, SpotterModel } from "../../core/hearing/spotter";
import { readTokens, type TranscriberModel } from "../../core/hearing/transcriber";
import { NAME, STOP } from "../../core/hearing/ears";

/** The bytes of a file in public/hearing. */
export type ReadFile = (name: string) => Promise<Uint8Array>;

export const FILES = {
  spotter: { encoder: "spotter-encoder.onnx", predictor: "spotter-decoder.onnx", joiner: "spotter-joiner.onnx", tokens: "spotter-tokens.txt" },
  words: { encoder: "words-encoder.ort", decoder: "words-decoder.ort", tokens: "words-tokens.txt" },
} as const;

const session = async (read: ReadFile, name: string) => ort.InferenceSession.create(await read(name), { executionProviders: ["wasm"] });
const floats = (t: ort.Tensor) => t.data as Float32Array;
const ints = (values: readonly number[]) => new ort.Tensor("int64", BigInt64Array.from(values, BigInt), [1, values.length]);

/** An empty tensor for a model input: unknown sizes become 1. */
function zeros(info: ort.InferenceSession.ValueMetadata, sizes: (name: string) => number = () => 1): ort.Tensor {
  if (!info.isTensor) throw new Error(`${info.name} is not a tensor`);
  const dims = info.shape.map((d) => (typeof d === "number" ? d : sizes(d)));
  const size = dims.reduce((a, b) => a * b, 1);
  return info.type === "int64" ? new ort.Tensor("int64", new BigInt64Array(size), dims) : new ort.Tensor("float32", new Float32Array(size), dims);
}

const rows = (t: ort.Tensor) => {
  const width = t.dims[t.dims.length - 1];
  return Array.from({ length: t.size / width }, (_, i) => floats(t).slice(i * width, (i + 1) * width));
};

/** The name as the model may spell it: it has never seen the word, and accents differ. */
const NAME_SPELLINGS = ["▁K A Z O O", "▁CA Z O O", "▁GA Z O O", "▁GA Z U", "▁CA Z U", "▁K A Z U", "▁K A S O O"];

/** A keyword model of the k2-fsa project (Apache-2.0): a streaming Zipformer. Each one that is opened listens to a sound of its own. */
export async function loadSpotter(read: ReadFile): Promise<{ keywords: Keyword[]; open: () => SpotterModel }> {
  const [encoder, predictor, joiner] = await Promise.all([session(read, FILES.spotter.encoder), session(read, FILES.spotter.predictor), session(read, FILES.spotter.joiner)]);
  const list = new TextDecoder().decode(await read(FILES.spotter.tokens));
  const ids = new Map(list.trim().split("\n").map((line) => line.trim().split(" ") as [string, string]).map(([t, id]) => [t, Number(id)]));
  const tokens = (pieces: string) => pieces.split(" ").map((p) => ids.get(p) ?? -1);
  const fresh = () => Object.fromEntries(encoder.inputMetadata.filter((i) => i.name !== "x").map((i) => [i.name, zeros(i)]));
  const open = (): SpotterModel => {
    let state = fresh();
    return {
      window: 45,
      hop: 32,
      async encode(frames) {
        const out = await encoder.run({ x: new ort.Tensor("float32", frames, [1, frames.length / BANDS, BANDS]), ...state });
        state = Object.fromEntries(Object.keys(state).map((name) => [name, out[`new_${name}`]]));
        return rows(out.encoder_out);
      },
      predict: async (last) => floats((await predictor.run({ y: ints(last) })).decoder_out),
      async score(sound, predictions) {
        const n = predictions.length;
        const encoder_out = new Float32Array(n * sound.length);
        const decoder_out = new Float32Array(n * sound.length);
        predictions.forEach((p, i) => {
          encoder_out.set(sound, i * sound.length);
          decoder_out.set(p, i * sound.length);
        });
        const dims = [n, sound.length];
        return rows((await joiner.run({ encoder_out: new ort.Tensor("float32", encoder_out, dims), decoder_out: new ort.Tensor("float32", decoder_out, dims) })).logit);
      },
    };
  };
  const keywords = [...NAME_SPELLINGS.map((t) => ({ word: NAME, tokens: tokens(t) })), { word: STOP, tokens: tokens("▁ST O P") }];
  return { keywords, open };
}

/** Moonshine tiny, English (MIT). */
export async function loadTranscriber(read: ReadFile): Promise<{ model: TranscriberModel; tokens: Uint8Array[] }> {
  const [encoder, decoder] = await Promise.all([session(read, FILES.words.encoder), session(read, FILES.words.decoder)]);
  const memory = decoder.inputMetadata.filter((i) => i.name.startsWith("past_key_values"));
  let sound: Record<string, ort.Tensor> = {};
  let past: Record<string, ort.Tensor> = {};
  let first = true;
  const model: TranscriberModel = {
    async listen(samples) {
      const mask = new ort.Tensor("int64", new BigInt64Array(samples.length).fill(1n), [1, samples.length]);
      const { last_hidden_state } = await encoder.run({ input_values: new ort.Tensor("float32", samples, [1, samples.length]), attention_mask: mask });
      sound = { encoder_hidden_states: last_hidden_state, encoder_attention_mask: mask };
      past = Object.fromEntries(memory.map((i) => [i.name, zeros(i, (d) => (d === "batch_size" ? 1 : 0))]));
      first = true;
    },
    async next(token) {
      const out = await decoder.run({ ...sound, ...past, input_ids: ints([token]), use_cache_branch: new ort.Tensor("bool", [!first], [1]) });
      for (const name of Object.keys(past)) {
        // What it made of the sound is only given the first time, and stays the same.
        if (first || name.includes("decoder")) past[name] = out[name.replace("past_key_values", "present")];
      }
      first = false;
      return floats(out.logits);
    },
  };
  return { model, tokens: readTokens(new TextDecoder().decode(await read(FILES.words.tokens))) };
}
