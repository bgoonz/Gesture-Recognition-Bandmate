import { describe, expect, it } from "vitest";
import { Shelf, type FileStore, type Release } from "./shelf";

const SITE = "https://bandmate.test/";

function memoryStore(): FileStore & { size: () => number } {
  const kept = new Map<string, Response>();
  const url = (r: RequestInfo | URL) => (r instanceof Request ? r.url : String(r));
  return {
    match: async (r) => kept.get(url(r))?.clone(),
    put: async (r, answer) => void kept.set(url(r), answer),
    delete: async (r) => kept.delete(url(r)),
    keys: async () => [...kept.keys()].map((u) => new Request(u)),
    size: () => kept.size,
  };
}

const release = (version: string, app = version): Release => ({ version, files: [["", `page-${version}`], [`assets/${app}.js`, app], ["model.task", "model"]] });

/** A web host with one version on it. `asked`: what was downloaded. */
function host(version: string, broken: string | null = null) {
  const asked: string[] = [];
  const download = async (url: string) => {
    const path = url.slice(SITE.length);
    asked.push(path);
    if (path === broken) return new Response("<!doctype html>", { headers: { "content-type": "text/html" } });
    return new Response(`${path} of ${version}`, { headers: { "content-type": path ? "text/javascript" : "text/html" } });
  };
  return { asked, download };
}

const text = async (shelf: Shelf, path: string) => {
  const release = await shelf.inUse();
  return release && (await (await shelf.find(release, SITE + path))?.text());
};

describe("the app's files on this computer", () => {
  it("the first version is used as soon as it is complete", async () => {
    const shelf = new Shelf(memoryStore(), SITE);
    expect(await shelf.inUse()).toBeNull();
    await shelf.stock(release("one"), host("one").download);
    expect((await shelf.inUse())?.version).toBe("one");
    expect(await text(shelf, "")).toBe(" of one");
    expect(await text(shelf, "other")).toBeUndefined();
  });

  it("a newer version waits until it is chosen, and then leaves nothing of the old one behind", async () => {
    const store = memoryStore();
    const shelf = new Shelf(store, SITE);
    await shelf.stock(release("one"), host("one").download);
    const size = store.size();
    const two = host("two");
    await shelf.stock(release("two"), two.download);
    expect(two.asked.sort()).toEqual(["", "assets/two.js"]); // the model didn't change
    expect(await text(shelf, "")).toBe(" of one");
    expect(await text(shelf, "assets/one.js")).toBe("assets/one.js of one");
    expect((await shelf.waiting())?.version).toBe("two");

    expect(await shelf.useWaiting()).toBe(true);
    expect(await text(shelf, "")).toBe(" of two");
    expect(await text(shelf, "model.task")).toBe("model.task of one");
    expect(await text(shelf, "assets/one.js")).toBeUndefined();
    expect(store.size()).toBe(size);
    expect(await shelf.useWaiting()).toBe(false);
  });

  it("an incomplete download changes nothing, and is picked up where it stopped", async () => {
    const shelf = new Shelf(memoryStore(), SITE);
    await shelf.stock(release("one"), host("one").download);
    await expect(shelf.stock(release("two"), host("two", "assets/two.js").download)).rejects.toThrow("assets/two.js");
    expect(await shelf.waiting()).toBeNull();
    expect(await text(shelf, "")).toBe(" of one");
    const again = host("two");
    await shelf.stock(release("two"), again.download);
    expect(again.asked).toEqual(["assets/two.js"]);
  });

  it("when the site goes back to the version in use, nothing waits any more", async () => {
    const shelf = new Shelf(memoryStore(), SITE);
    await shelf.stock(release("one"), host("one").download);
    await shelf.stock(release("two"), host("two").download);
    await shelf.stock(release("one"), host("one").download);
    expect(await shelf.waiting()).toBeNull();
    expect(await text(shelf, "assets/one.js")).toBe("assets/one.js of one");
  });
});
