// The app's own files, kept on this computer so it opens with no internet, and so that a new
// version never turns up by itself: it is downloaded to the shelf beside the one in use, and used
// only once the player says so. A file that is the same in both versions is kept once.
// Shared by the page (services/offline.ts) and the service worker (services/serviceWorker.ts).

/** Everything one version of the app is made of: each path with a fingerprint of its contents. "" is the page itself. */
export interface Release {
  version: string;
  files: readonly (readonly [path: string, fingerprint: string])[];
}

export type FileStore = Pick<Cache, "match" | "put" | "delete" | "keys">;

export const SHELF = "bandmate-app";
const IN_USE = "bandmate-shelf/in-use.json";
const WAITING = "bandmate-shelf/waiting.json";
/** Downloads at a time: the music may be playing. */
const AT_ONCE = 4;

export class Shelf {
  /** `site`: the app's address, ending in a slash. */
  constructor(
    private readonly store: FileStore,
    private readonly site: string,
  ) {}

  private url = (path: string) => new URL(path, this.site).href;
  private fileUrl = ([path, fingerprint]: Release["files"][number]) => `${this.url(path)}?file=${fingerprint}`;

  private async read(name: string): Promise<Release | null> {
    const saved = await this.store.match(this.url(name));
    return saved ? ((await saved.json()) as Release) : null;
  }
  private write = (name: string, release: Release) => this.store.put(this.url(name), new Response(JSON.stringify(release)));

  /** The version the app opens with, or null before the first one is complete. */
  inUse = () => this.read(IN_USE);
  /** A newer version, complete, that the player hasn't chosen yet. */
  waiting = () => this.read(WAITING);

  /**
   * Download what is missing of a release. The first one is used from then on; a later one waits.
   * Throws, and changes nothing, if any file can't be had; what did arrive is kept for the next try.
   */
  async stock(release: Release, download: (url: string) => Promise<Response>) {
    const files = [...release.files];
    const fetchNext = async (): Promise<void> => {
      for (let file = files.shift(); file; file = files.shift()) {
        const key = this.fileUrl(file);
        if (await this.store.match(key)) continue;
        const answer = await download(this.url(file[0]));
        // A web host may answer a missing file with the page itself.
        const isPage = answer.headers.get("content-type")?.includes("text/html") ?? false;
        if (!answer.ok || (isPage && file[0] !== "")) throw new Error(`could not download ${file[0] || "the page"}`);
        await this.store.put(key, new Response(await answer.blob(), { headers: answer.headers })); // a new Response: a redirected one can't answer for the page
      }
    };
    await Promise.all(Array.from({ length: AT_ONCE }, fetchNext));
    const inUse = await this.inUse();
    if (!inUse) await this.write(IN_USE, release);
    else if (inUse.version === release.version) await this.store.delete(this.url(WAITING)); // the site went back to this one
    else await this.write(WAITING, release);
    await this.tidy();
  }

  /** Switch to the waiting version. False if there is none. */
  async useWaiting(): Promise<boolean> {
    const release = await this.waiting();
    if (!release) return false;
    await this.write(IN_USE, release);
    await this.store.delete(this.url(WAITING));
    await this.tidy();
    return true;
  }

  /** The file at this address in a release, if it is one of its files. */
  async find(release: Release, url: string): Promise<Response | undefined> {
    const file = release.files.find(([path]) => this.url(path) === url);
    return file && (await this.store.match(this.fileUrl(file)));
  }

  /** Throw out files that no version on the shelf uses. */
  private async tidy() {
    const releases = [await this.inUse(), await this.waiting()].filter((r) => r !== null);
    const keep = new Set([this.url(IN_USE), this.url(WAITING), ...releases.flatMap((r) => r.files.map(this.fileUrl))]);
    for (const { url } of await this.store.keys()) if (!keep.has(url)) await this.store.delete(url);
  }
}
