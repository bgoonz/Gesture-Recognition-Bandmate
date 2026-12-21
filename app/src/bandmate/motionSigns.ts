// Movement signs at run time: follows each hand, matches its movement against the taught
// ones, and says which hands are still finishing a movement (so their end shape isn't read
// as a held sign). Kept apart from Bandmate so the frame loop only asks one question.
import type { SignClassifier } from "../core/signs/classifier";
import type { Hand } from "../core/signs/features";
import { checkMovement, type MovementCheck } from "../core/signs/motion/checks";
import { MotionClassifier } from "../core/signs/motion/classifier";
import { MotionSpotter, type MotionFired } from "../core/signs/motion/spotter";
import { HandTracks } from "../core/signs/motion/tracks";
import type { Sign } from "../core/signs/types";

export class MotionSigns {
  readonly classifier: MotionClassifier;
  private readonly tracks = new HandTracks();
  private readonly spotter: MotionSpotter;

  constructor(strictness: number) {
    this.classifier = new MotionClassifier({ strictness });
    this.spotter = new MotionSpotter(this.classifier);
  }

  setSigns(signs: Sign[]) {
    this.classifier.setSigns(signs);
  }

  set strictness(v: number) {
    this.classifier.strictness = v;
  }

  /** After a gap, a mode change or a new vocabulary: nothing carries over. */
  reset() {
    this.tracks.reset();
    this.spotter.reset();
  }

  /** A held sign fired: movements wait out the same cooldown. */
  heldFired(now: number) {
    this.spotter.noteFired(now);
  }

  /**
   * Follow this frame's hands. `listen` = false (recording, or nothing to match) only keeps
   * the tracks up to date. Returns the movement that just finished, if any, and the hands
   * that should not be read as held signs right now.
   */
  update(hands: Hand[], now: number, listen: boolean): { fired: MotionFired | null; busy: Set<Hand> } {
    const tracks = this.tracks.update(hands, now);
    const fired = listen ? this.spotter.update(tracks, now) : null;
    const busy = new Set<Hand>();
    tracks.forEach((t, i) => {
      if (this.spotter.settling(t.id)) busy.add(hands[i]);
    });
    return { fired, busy };
  }

  /** For the Train readout: the closest movement right now, if any is near. */
  closestText(): string {
    const c = this.spotter.closest;
    return c && c.ratio < 2 ? `movement closest: ${c.sign.name}, distance ${c.distance.toFixed(2)} / limit ${c.limit.toFixed(2)}` : "";
  }

  check(sign: Sign, variant: number, held: SignClassifier): MovementCheck {
    return checkMovement(sign, variant, this.classifier, held);
  }
}
