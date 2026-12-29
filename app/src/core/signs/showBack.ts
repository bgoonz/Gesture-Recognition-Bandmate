// "Now show it to me": after a recording the player drops their hand and makes the sign again,
// to find out right away whether it works.
import { clashAdvice, type Verdict } from "./shapeCheck";

/** drop: put the hand away first. show: make the sign. heard: recognized. missed: not in time, but still looking. */
export type ShowStage = "drop" | "show" | "heard" | "missed";

/** The hand must be away from the sign this long, the same as before a sign can fire again. */
const AWAY_MS = 400;
/** With a hand in view for this long and no sign, say so. */
const PATIENCE_MS = 6000;

export interface Seen {
  /** A hand is in view. */
  hand: boolean;
  /** The sign it is read as this frame, "just playing" included. */
  sign: string | null;
  /** The sign that went off on this frame. */
  fired: string | null;
}

export class ShowBack {
  stage: ShowStage = "drop";
  /** What the hand was taken for instead, when that is why it was missed. */
  mistakenFor: string | null = null;
  private awaySince: number | null = null;
  private last: number | null = null;
  private looked = 0;
  private readonly taken = new Map<string, number>();

  constructor(readonly signId: string) {}

  /** True on the frame the sign is recognized; also each time it's made again after that. */
  update(now: number, { hand, sign, fired }: Seen): boolean {
    const passed = Math.min(100, now - (this.last ?? now));
    this.last = now;
    if (this.stage === "drop") {
      if (sign === this.signId) this.awaySince = null;
      else if (now - (this.awaySince ??= now) >= AWAY_MS) this.stage = "show";
      return false;
    }
    if (fired === this.signId) {
      this.stage = "heard";
      return true;
    }
    if (this.stage === "show" && hand) {
      this.looked += passed;
      if (sign && sign !== this.signId) this.taken.set(sign, (this.taken.get(sign) ?? 0) + passed);
      if (this.looked >= PATIENCE_MS) {
        this.stage = "missed";
        const [most] = [...this.taken].sort((a, b) => b[1] - a[1]);
        this.mistakenFor = most && most[1] >= PATIENCE_MS / 3 ? most[0] : null;
      }
    }
    return false;
  }
}

/** What to say after showing it: what the recording promised, corrected by what happened. */
export function finalVerdict(recorded: Verdict, stage: ShowStage, mistakenFor: { id: string; name: string } | null): Verdict {
  if (stage !== "missed") return recorded;
  if (mistakenFor) return { word: "Clashes", other: mistakenFor, advice: [clashAdvice(mistakenFor)] };
  if (recorded.word === "Clashes") return recorded;
  return { word: "Weak", other: null, advice: ["I didn't recognize it that time. Match the outline, or record more of it."] };
}

