// Runs beside the page and answers for the app's own files from this computer (core/offline/shelf.ts),
// so the app opens with no internet. Built to sw.js by build/offline.ts; it doesn't exist in development.
import { Shelf, SHELF, type Release } from "../core/offline/shelf";

/** Every file of this build, filled in by build/offline.ts. */
declare const __RELEASE__: Release;

// The browser's types for service workers clash with the page's, so here is the little that is used.
interface Waits {
  waitUntil(work: Promise<unknown>): void;
}
interface Asks extends Waits {
  request: Request;
  respondWith(answer: Promise<Response>): void;
}
interface Worker {
  registration: { scope: string };
  clients: { claim(): Promise<void> };
  addEventListener(type: "install" | "activate", on: (e: Waits) => void): void;
  addEventListener(type: "fetch", on: (e: Asks) => void): void;
}
const worker = self as unknown as Worker;

const site = worker.registration.scope;
/** On this computer's own address, several versions of the app take turns: what the server has now goes first. */
const developing = ["localhost", "127.0.0.1"].includes(new URL(site).hostname);

const shelf = caches.open(SHELF).then((store) => new Shelf(store, site));
let inUse: Release | null = null;

// A new version is downloaded here and then waits on the shelf. This never calls skipWaiting().
worker.addEventListener("install", (e) => e.waitUntil(shelf.then((s) => s.stock(__RELEASE__, (url) => fetch(url, { cache: "no-cache" })))));
worker.addEventListener("activate", (e) => e.waitUntil(worker.clients.claim()));

worker.addEventListener("fetch", (e) => {
  const { request } = e;
  const { origin, search } = new URL(request.url);
  const opensPage = request.mode === "navigate";
  if (!["GET", "HEAD"].includes(request.method) || origin !== new URL(site).origin || (search && !opensPage)) return;
  e.respondWith(answer(request, opensPage));
});

async function answer(request: Request, opensPage: boolean): Promise<Response> {
  if (opensPage && developing) {
    const live = await fetch(request).catch(() => null);
    if (live) return live;
  }
  const s = await shelf;
  if (opensPage || !inUse) inUse = await s.inUse(); // it only changes when the page is opened again
  const kept = inUse && (await s.find(inUse, opensPage ? site : request.url));
  if (!kept) return fetch(request);
  return request.method === "HEAD" ? new Response(null, { headers: kept.headers }) : kept;
}
