// Finds "Kazoo, <command>" in a stream of speech transcripts. Pure, so it is unit-tested and
// works with any recognizer (the browser's today, a local wake-word model later).
//
// Two ways to talk:
//   "Kazoo, bring in the congas"   wake word and command in one breath
//   "Kazoo." … "bring in the congas"   the command follows within a few seconds
// "Kazoo, stop" runs as soon as it is heard, without waiting for the recognizer to settle.

/** "Kazoo", "hey Kazoo", and the ways recognizers tend to spell it. */
export const WAKE_WORD = /\b(?:hey\s+|ok\s+|okay\s+)?(?:kazoo+(?:'?s)?|ka[\s-]?zoo+|kazu+|[ck]a[sz]oo|kuzoo|kezoo|gazoo|car\s?zoo)\b[\s,.!?:;-]*/i;
const STOP = /^(stop|stop it|stop all|stop everything|panic|kill it)\b/i;

export type WakeEvent = { kind: "wake" } | { kind: "command"; text: string };

export class WakeParser {
  /** How long after a lone "Kazoo" the next sentence counts as the command. */
  windowMs: number;
  private awakeUntil = 0;
  private announced = false; // a "wake" was reported for the current utterance
  private stopped = false; // "Kazoo, stop" already ran from an unfinished transcript

  constructor({ windowMs = 6000 } = {}) {
    this.windowMs = windowMs;
  }

  /** Take what is said until `until` as a command, without the name (push to talk). */
  open(until: number) {
    this.awakeUntil = until;
  }

  get awake() {
    return this.awakeUntil > 0;
  }

  /** Feed the current utterance's transcript; isFinal when the recognizer has settled it. */
  feed(text: string, isFinal: boolean, now: number): WakeEvent | null {
    if (this.awakeUntil && now > this.awakeUntil) this.awakeUntil = 0;
    const m = WAKE_WORD.exec(text);
    const after = m ? text.slice(m.index + m[0].length).trim() : "";

    if (!isFinal) {
      if (!m) return null;
      if (STOP.test(after) && !this.stopped) {
        this.stopped = true;
        this.announced = true;
        return { kind: "command", text: "stop" };
      }
      if (!this.announced && !this.stopped) {
        this.announced = true;
        return { kind: "wake" };
      }
      return null;
    }

    // Final: the utterance is over.
    const wasStopped = this.stopped;
    const announced = this.announced;
    this.stopped = false;
    this.announced = false;
    if (m) {
      if (wasStopped) return null;
      if (after) {
        this.awakeUntil = 0;
        return { kind: "command", text: after };
      }
      this.awakeUntil = now + this.windowMs;
      return announced ? null : { kind: "wake" };
    }
    if (this.awakeUntil && text.trim()) {
      this.awakeUntil = 0;
      return { kind: "command", text: text.trim() };
    }
    return null;
  }
}
