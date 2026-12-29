// Puts the speech models of Kazoo's own hearing in public/hearing (about 50 MB, once), from the
// sherpa-onnx project's downloads. Where they come from and why these: docs/research/kazoo-hearing.md.
import { createHash } from "node:crypto";
import { mkdir, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import bzip from "seek-bzip";

const FROM = "https://github.com/k2-fsa/sherpa-onnx/releases/download";
/** The web host (Cloudflare Pages) refuses files over 25 MB, so larger ones are stored in pieces. */
const PIECE = 20 * 1024 * 1024;

const ARCHIVES = [
  {
    // Hears the name. By the k2-fsa project, Apache-2.0.
    url: `${FROM}/kws-models/sherpa-onnx-kws-zipformer-gigaspeech-3.3M-2024-01-01.tar.bz2`,
    sha256: "f170013b4716e41b62b9bfd809687c207cef798ef9bc6534d524e17af9b6561a",
    files: {
      "encoder-epoch-12-avg-2-chunk-16-left-64.int8.onnx": "spotter-encoder.onnx",
      "decoder-epoch-12-avg-2-chunk-16-left-64.int8.onnx": "spotter-decoder.onnx",
      "joiner-epoch-12-avg-2-chunk-16-left-64.int8.onnx": "spotter-joiner.onnx",
      "tokens.txt": "spotter-tokens.txt",
      "README.md": "spotter-README.md",
    },
  },
  {
    // Turns what follows into words: Moonshine tiny, English, MIT.
    url: `${FROM}/asr-models/sherpa-onnx-moonshine-tiny-en-quantized-2026-02-27.tar.bz2`,
    sha256: "9ec31b342d8fa3240c3b81b8f82e1cf7e3ac467c93ca5a999b741d5887164f8d",
    files: { "encoder_model.ort": "words-encoder.ort", "decoder_model_merged.ort": "words-decoder.ort", "tokens.txt": "words-tokens.txt", LICENSE: "words-LICENSE.txt" },
  },
];

/** The files in a tar archive, by their name without folders. */
function* untar(tar) {
  const text = (from, length) => tar.toString("utf8", from, from + length).split("\0")[0].trim();
  let long = ""; // a name over 100 characters comes in an entry of its own, just before
  for (let at = 0; at + 512 <= tar.length && tar[at]; ) {
    const size = parseInt(text(at + 124, 12), 8) || 0;
    const type = text(at + 156, 1);
    const name = long || text(at, 100);
    long = type === "L" ? text(at + 512, size) : "";
    if (type === "0" || type === "") yield [name.split("/").pop(), tar.subarray(at + 512, at + 512 + size)];
    at += 512 + Math.ceil(size / 512) * 512;
  }
}

/** Does nothing when they are there already. */
export async function fetchHearing(publicDir) {
  const dir = join(publicDir, "hearing");
  const list = join(dir, "files.json"); // written last: it says the rest is complete
  if (await stat(list).then(() => true, () => false)) return false;
  await mkdir(dir, { recursive: true });
  const pieces = {};
  await Promise.all(ARCHIVES.map(async ({ url, sha256, files }) => {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const archive = Buffer.from(await res.arrayBuffer());
    if (createHash("sha256").update(archive).digest("hex") !== sha256) throw new Error(`${url} isn't the file it should be`);
    const found = new Map(untar(Buffer.from(bzip.decode(archive))));
    for (const [from, to] of Object.entries(files)) {
      const data = found.get(from);
      if (!data) throw new Error(`${from} is missing from ${url}`);
      if (data.length <= PIECE) await writeFile(join(dir, to), data);
      else {
        pieces[to] = Math.ceil(data.length / PIECE);
        for (let i = 0; i < pieces[to]; i++) await writeFile(join(dir, `${to}.${i}`), data.subarray(i * PIECE, (i + 1) * PIECE));
      }
    }
  }));
  await writeFile(list, JSON.stringify({ pieces }));
  return true;
}
