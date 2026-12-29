// Checks a recording of hands in a thread of its own: it takes seconds, and music may be playing.
import type { HandsFile } from "../core/replay/handsFile";
import { checkHands, type Report } from "../core/replay/replay";

export type CheckAnswer = { ok: true; report: Report } | { ok: false; error: string };

self.addEventListener("message", (e: MessageEvent<HandsFile>) => {
  const reply = (a: CheckAnswer) => self.postMessage(a);
  try {
    reply({ ok: true, report: checkHands(e.data) });
  } catch (error) {
    reply({ ok: false, error: (error as Error).message });
  }
});
