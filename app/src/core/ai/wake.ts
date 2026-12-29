// Finds "Kazoo, <command>" in a stream of speech transcripts. Pure, so it is unit-tested and
// works with any recognizer (the browser's today, a local wake-word model later).
//
// Two ways to talk:
//   "Kazoo, bring in the congas"   wake word and command in one breath
//   "Kazoo." … "bring in the congas"   the command follows within a few seconds
// A command that breaks off ("Kazoo, can you play" …) waits for its other half.
// While push to talk is held, everything said is one command, which ends when the key is let go.
// "Kazoo, stop" runs without waiting for the recognizer to settle: a third of a second after
// "stop" is heard, if no more words came ("stop the drums" stops only the drums).

import { unfinished } from "./unfinished";

/** "Kazoo", "hey Kazoo", and the ways recognizers tend to spell it. */
export const WAKE_WORD = /\b(?:hey\s+|ok\s+|okay\s+)?(?:kh?azoo+(?:m|'?s)?|kazew|ka[\s-]?zoo+|kazu+|[ck]a[sz]oo|kuzoo|kezoo|gazoo|car\s?zoo)\b[\s,.!?:;-]*/i;
const STOP = /^(?:stop|stop it|stop all|stop everything|panic|kill it)[\s.!,]*$/i; // and nothing after it: "stop the drums" stops only those

const NEVER_MIND = /^(?:never ?mind|forget it|cancel)\b/i;

/**
 * more: part of a command, waiting for the rest; `text` is all of it so far.
 * stopping: "stop" was heard; call stopNow() if nothing else is after STOP_WAIT_MS.
 */
export type WakeEvent = { kind: "wake" } | { kind: "stopping" } | { kind: "command" | "more"; text: string };

/** How long "stop" waits for more words. */
export const STOP_WAIT_MS = 350;

export class WakeParser {
  /** How long after a lone "Kazoo", or half a command, the next sentence still counts. */
  windowMs: number;
  /** Whether these words answer a question Kazoo just asked; those need no name. */
  private readonly isAnswer: (text: string) => boolean;
  private awakeUntil = 0;
  private held = ""; // the command so far, waiting for the rest
  private talking = false; // push to talk is down
  private settled = true; // no utterance is in progress
  private announced = false; // a "wake" was reported for the current utterance
  private stopped = false; // "Kazoo, stop" already ran from an unfinished transcript

  constructor({ windowMs = 6000, isAnswer = () => false }: { windowMs?: number; isAnswer?: (text: string) => boolean } = {}) {
    this.windowMs = windowMs;
    this.isAnswer = isAnswer;
  }

  /** Push to talk: until release(), everything said is one command and needs no name. */
  hold() {
    this.talking = true;
    this.held = "";
    this.settled = true;
    this.awakeUntil = Infinity;
  }

  /** The key was let go. Returns the command, or null if the recognizer is still working on it (until `until`). */
  release(until: number): string | null {
    this.talking = false;
    if (this.held && this.settled) return this.flush();
    this.awakeUntil = until;
    return null;
  }

  /** Nothing more came: whatever was held is the command. */
  flush(): string | null {
    const text = this.held;
    this.held = "";
    this.awakeUntil = 0;
    return text || null;
  }

  /** "Kazoo, stop" was all there was: run it, and ignore the settled version of it. */
  stopNow(): string {
    this.stopped = true;
    this.held = "";
    return "stop";
  }

  get awake() {
    return this.awakeUntil > 0;
  }

  /** Whether words count without the name now. */
  attentive(now: number) {
    return this.talking || !!this.held || now <= this.awakeUntil;
  }

  /** Half a command is waiting for the rest. */
  get waiting() {
    return !!this.held;
  }

  /** Feed the current utterance's transcript; isFinal when the recognizer has settled it. */
  feed(text: string, isFinal: boolean, now: number): WakeEvent | null {
    // Half a command doesn't time out here: the caller decides when to flush it.
    if (this.awakeUntil && !this.held && now > this.awakeUntil) this.awakeUntil = 0;
    this.settled = isFinal;
    const m = WAKE_WORD.exec(text);
    const after = m ? text.slice(m.index + m[0].length).trim() : "";

    if (!isFinal) {
      if (!m) return null;
      if (STOP.test(after) && !this.stopped) {
        this.announced = true;
        return { kind: "stopping" };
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
      if (!this.talking) this.held = ""; // the name again: a fresh start
      if (after) return this.take(after, now);
      if (!this.talking) this.awakeUntil = now + this.windowMs;
      return announced ? null : { kind: "wake" };
    }
    if (!this.awakeUntil && this.isAnswer(text)) return { kind: "command", text: text.trim() };
    return this.awakeUntil && text.trim() ? this.take(text.trim(), now) : null;
  }

  /** Add a finished sentence to the command, and decide whether that is all of it. */
  private take(text: string, now: number): WakeEvent {
    const dropped = this.held && NEVER_MIND.test(text);
    const whole = STOP.test(text) ? text : dropped ? "" : `${this.held} ${text}`.trim();
    if (!STOP.test(text) && (this.talking || dropped || unfinished(whole))) {
      this.held = whole;
      if (!this.talking) this.awakeUntil = dropped ? 0 : now + this.windowMs;
      return { kind: "more", text: whole };
    }
    this.held = "";
    if (!this.talking) this.awakeUntil = 0;
    return { kind: "command", text: whole };
  }
}
