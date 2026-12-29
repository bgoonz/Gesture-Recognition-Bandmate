// Hand tracking in a worker (visionWorker.ts). If the browser can't run it there, it runs on the
// page instead, as it used to.
import type { HandReading } from "../core/signs/features";
import { HandTracker } from "./handTracker";
import type { VisionService } from "./vision";
import type { VisionAnswer, VisionRequest } from "./visionWorker";

/** Longer than a busy computer ever takes over loading, or over its slow first picture. */
const ANSWER_MS = 30_000;

export class WorkerHandTracker implements VisionService {
  private worker: Worker | null = null;
  private loaded = false;
  private delegate = "";
  /** Used instead of the worker once the worker has failed to load. */
  private onPage: HandTracker | null = null;
  private abort: ((e: Error) => void) | null = null;

  get ready() {
    return this.onPage?.ready ?? this.loaded;
  }

  get runsOn() {
    return this.onPage?.runsOn ?? (this.loaded ? `${this.delegate}, own thread` : "");
  }

  async load() {
    if (this.ready) return;
    if (this.onPage) return this.onPage.load();
    try {
      this.worker = new Worker(new URL("./visionWorker.ts", import.meta.url), { type: "module" });
      await this.ask({ type: "load", site: new URL(import.meta.env.BASE_URL, location.href).href });
      this.loaded = true;
    } catch (e) {
      console.warn("Hand tracking can't run in a worker here; running it on the page", e);
      this.reset();
      const tracker = new HandTracker();
      await tracker.load(); // no internet and no local files: throws, and the next load() tries the worker again
      this.onPage = tracker;
    }
  }

  async detect(video: HTMLVideoElement, time: number): Promise<HandReading[]> {
    if (this.onPage) return this.onPage.detect(video, time);
    const picture = await createImageBitmap(video);
    return this.ask({ type: "detect", picture, time }, [picture]);
  }

  reset() {
    this.onPage?.reset();
    this.worker?.terminate();
    this.worker = null;
    this.loaded = false;
    this.abort?.(new Error("hand tracking was restarted"));
  }

  private ask(request: VisionRequest, transfer: Transferable[] = []): Promise<HandReading[]> {
    const { worker } = this;
    if (!worker) return Promise.reject(new Error("hand tracking isn't loaded"));
    let timer: ReturnType<typeof setTimeout> | undefined;
    return new Promise<HandReading[]>((resolve, reject) => {
      timer = setTimeout(() => reject(new Error("hand tracking stopped answering")), ANSWER_MS);
      this.abort = reject;
      worker.onmessage = ({ data }: MessageEvent<VisionAnswer>) => {
        if (!data.ok) return reject(new Error(data.error));
        this.delegate = data.delegate ?? "";
        resolve(data.hands);
      };
      worker.onerror = (e) => reject(new Error(e.message || "the worker didn't start"));
      worker.postMessage(request, transfer);
    }).finally(() => clearTimeout(timer));
  }
}
