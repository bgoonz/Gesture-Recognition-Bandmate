// The scheduler's heartbeat: a Worker that ticks every 10 ms even while the window is hidden
// behind the DAW. If a Worker can't be made, a page timer does the job (it throttles when hidden).
import type { Ticker } from "../core/scheduler/scheduler";

export class WorkerTicker implements Ticker {
  private worker: Worker | null = null;
  private timer: ReturnType<typeof setInterval> | undefined;

  constructor(private readonly ms = 10) {}

  start(onTick: () => void) {
    this.stop();
    try {
      this.worker = new Worker(new URL("./tickWorker.ts", import.meta.url), { type: "module" });
      this.worker.addEventListener("message", onTick);
      this.worker.postMessage(this.ms);
    } catch (e) {
      console.warn("No worker for the scheduler tick; using a page timer", e);
      this.timer = setInterval(onTick, this.ms);
    }
  }

  stop() {
    this.worker?.postMessage(null);
    this.worker?.terminate();
    this.worker = null;
    clearInterval(this.timer);
  }
}
