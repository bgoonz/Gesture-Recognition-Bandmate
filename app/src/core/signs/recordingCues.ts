// What a recording says and beeps, so the player can look at their instrument, not the screen.
import type { RecordingView } from "./recording";

export type Tone = "count" | "start" | "end" | "lost";
export type Cue = { tone: Tone } | { say: string };

/** The last seconds of a countdown that click. */
const CLICKS = 3;

/** Compares each view of a recording with the one before, and gives the cues for what changed. */
export class RecordingCues {
  private last: Pick<RecordingView, "say" | "capturing" | "countdown" | "waiting"> = { say: "", capturing: false, countdown: 0, waiting: null };

  next({ say, capturing, countdown, waiting }: RecordingView): Cue[] {
    const was = this.last;
    this.last = { say, capturing, countdown, waiting };
    const cues: Cue[] = [];
    if (waiting === "paused" && was.waiting !== "paused") cues.push({ tone: "lost" }, { say: "I can't see your hand" });
    else if (was.capturing && !capturing) cues.push({ tone: "end" });
    if (capturing && !was.capturing) cues.push({ tone: "start" });
    if (countdown !== was.countdown && countdown > 0 && countdown <= CLICKS) cues.push({ tone: "count" });
    if (say !== was.say) cues.push({ say });
    return cues;
  }
}
