import type { HandsFile } from "../core/replay/handsFile";
import type { Report } from "../core/replay/replay";
import type { CheckAnswer } from "./checkWorker";

/** How the signs did on a recording of hands (checkWorker.ts). */
export function checkInBackground(file: HandsFile): Promise<Report> {
  const worker = new Worker(new URL("./checkWorker.ts", import.meta.url), { type: "module" });
  return new Promise<Report>((resolve, reject) => {
    worker.onmessage = ({ data }: MessageEvent<CheckAnswer>) => (data.ok ? resolve(data.report) : reject(new Error(data.error)));
    worker.onerror = (e) => reject(new Error(e.message || "the check didn't start"));
    worker.postMessage(file);
  }).finally(() => worker.terminate());
}
