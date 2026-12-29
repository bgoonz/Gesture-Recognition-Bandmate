// Muting a layer and bringing it back: by voice, or with a sign that does both in turn.
import type { Layer } from "../core/intents/intents";
import { layerOf, type Playing } from "../core/music/playing";
import type { PartKind } from "../core/rhythm/part";
import type { Bandmate } from "./Bandmate";

/** Written layers go up to this much louder than written. */
const LOUDEST = 150;

export class Layers {
  /** What each layer was playing when it was muted or stopped. */
  private readonly muted = new Map<Layer, Playing>();

  constructor(private readonly app: Bandmate) {}

  isMuted = (layer: Layer) => this.muted.has(layer) && !this.playing(layer);

  private playing(layer: Layer): Playing | null {
    const now = this.app.playing();
    return now && layerOf(now, layer);
  }

  /** Before something stops a layer: "bring the bass back" then means this one. */
  remember(layer: Layer): Playing | null {
    const now = this.playing(layer);
    if (now) this.muted.set(layer, now);
    return now;
  }

  /** False when the layer isn't playing. */
  mute(layer: Layer): boolean {
    const { player, progression } = this.app;
    const now = this.remember(layer);
    if (!now) return false;
    now.rhythms.forEach((id) => player.stop(id));
    now.parts.forEach((p) => player.stopParts(p.kind));
    if (now.loop.length) this.app.loops.play([]);
    if (now.progression) progression.stopAtBar();
    else if (now.chord) this.app.runIntent({ type: "CHORD_OFF" }, "Mute");
    return true;
  }

  /** False when there is nothing to bring back. */
  bringBack(layer: Layer): boolean {
    const was = this.isMuted(layer) && this.muted.get(layer);
    if (!was) return false;
    this.muted.delete(layer);
    this.app.resume(was);
    return true;
  }

  toggle(layer: Layer): boolean {
    return this.mute(layer) || this.bringBack(layer);
  }

  forget() {
    this.muted.clear();
  }

  /** Percussion goes with the drums, as it does for muting. */
  setLevel(kind: PartKind, percent: number) {
    const level = Math.max(0, Math.min(LOUDEST, Math.round(percent)));
    this.app.player.levels[kind] = level;
    if (kind === "drums") this.app.player.levels.percussion = level;
  }

  /** The level of a layer as a knob position, 0 to 127, and back. */
  knob = (kind: PartKind | null) => (kind ? Math.round((this.app.player.levels[kind] / LOUDEST) * 127) : 0);
  turnKnob(kind: PartKind, value: number) {
    this.setLevel(kind, (value / 127) * LOUDEST);
  }
}
