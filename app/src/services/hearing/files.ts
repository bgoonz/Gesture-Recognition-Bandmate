// The files of Kazoo's own hearing: about 50 MB, fetched the first time it is turned on and kept
// in the browser, so that it also works without the internet. scripts/fetch-assets.mjs puts them
// in public/hearing.

const FOLDER = `${import.meta.env.BASE_URL}hearing/`;
/** Change this when the models change. */
const KEPT_AS = "kazoo-hearing-1";

async function fetchFile(name: string): Promise<Response> {
  const url = FOLDER + name;
  const cache = await globalThis.caches?.open(KEPT_AS).catch(() => undefined);
  const kept = await cache?.match(url);
  if (kept) return kept;
  const res = await fetch(url);
  // A server without the file may answer with the app's page.
  if (!res.ok || res.headers.get("content-type")?.includes("text/html")) throw new Error("its speech files aren't part of this copy of the app");
  await cache?.put(url, res.clone()).catch(() => {}); // no room: fetch it again next time
  return res;
}

const bytes = async (name: string) => new Uint8Array(await (await fetchFile(name)).arrayBuffer());

/** Reads a file. A large one is stored in pieces, because the web host refuses files over 25 MB. */
export async function readFile(name: string): Promise<Uint8Array> {
  const { pieces = {} } = (await (await fetchFile("files.json")).json()) as { pieces?: Record<string, number> };
  const n = pieces[name];
  if (!n) return bytes(name);
  const parts = await Promise.all(Array.from({ length: n }, (_, i) => bytes(`${name}.${i}`)));
  const whole = new Uint8Array(parts.reduce((sum, p) => sum + p.length, 0));
  let at = 0;
  for (const p of parts) {
    whole.set(p, at);
    at += p.length;
  }
  return whole;
}
