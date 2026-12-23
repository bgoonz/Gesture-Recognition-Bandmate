// Moving hands at run time: follows each hand, matches its moves against the signs that move
// and the modifiers, and says which hands are still finishing one (so their end shape isn't
// read as a held sign). Kept apart from Bandmate so the frame loop only asks one question.
import type { SignClassifier } from "../core/signs/classifier";
import type { Hand } from "../core/signs/features";
import { checkMovement, type MovementCheck } from "../core/signs/motion/checks";
import { MotionClassifier } from "../core/signs/motion/classifier";
import { checkModifier, type ModifierCheck } from "../core/signs/motion/modifierChecks";
import { ModifierClassifier } from "../core/signs/motion/modifierClassifier";
import { MotionSpotter, type MotionFired } from "../core/signs/motion/spotter";
import { HandTracks } from "../core/signs/motion/tracks";
import type { Sign } from "../core/signs/types";

export class MotionSigns {
  readonly classifier: MotionClassifier;
  readonly modifiers: ModifierClassifier;
  private readonly tracks = new HandTracks();
  private readonly spotter: MotionSpotter;

  constructor(strictness: number) {
    this.classifier = new MotionClassifier({ strictness });
    this.modifiers = new ModifierClassifier({ strictness });
    this.spotter = new MotionSpotter(this.classifier, this.modifiers);
  }

  setSigns(signs: Sign[]) {
    this.classifier.setSigns(signs);
    this.modifiers.setSigns(signs);
  }

  set strictness(v: number) {
    this.classifier.strictness = v;
    this.modifiers.strictness = v;
  }

  /** After a gap, a mode change or a new vocabulary: nothing carries over. */
  reset() {
    this.tracks.reset();
    this.spotter.reset();
  }

  /** A held sign fired: signs that move wait out the same cooldown. */
  heldFired(now: number) {
    this.spotter.noteFired(now);
  }

  /**
   * Follow this frame's hands; `held` is the held sign each one shows. `listen` = false
   * (recording) only keeps the tracks up to date. Returns the move that just finished, if any,
   * the hands still finishing one, and the hands whose shape belongs to the last modifier:
   * neither should be read as held signs right now.
   */
  update(hands: Hand[], now: number, listen: boolean, held: (Sign | null)[]): { fired: MotionFired | null; busy: Set<Hand>; muted: Set<Hand> } {
    const tracks = this.tracks.update(hands, now);
    const fired = listen ? this.spotter.update(tracks, now, held) : null;
    const busy = new Set<Hand>();
    const muted = new Set<Hand>();
    tracks.forEach((t, i) => {
      const sign = held[i];
      if (this.spotter.busy(t.id)) busy.add(hands[i]);
      else if (sign && this.spotter.isMuted(t.id, sign.id)) muted.add(hands[i]);
    });
    return { fired, busy, muted };
  }

  /** For the Train readout: the closest sign that moves right now, if any is near. */
  closestText(): string {
    const c = this.spotter.closest;
    return c && c.ratio < 2 ? `moving, closest: ${c.sign.name}, distance ${c.distance.toFixed(2)} / limit ${c.limit.toFixed(2)}` : "";
  }

  check(sign: Sign, variant: number, held: SignClassifier): MovementCheck {
    return checkMovement(sign, variant, this.classifier, held);
  }

  checkModifier(sign: Sign, modifierId: string, held: SignClassifier): ModifierCheck {
    return checkModifier(sign, modifierId, this.modifiers, held);
  }
}
