// Hits that do something: a sound that was taught, or a pad on a MIDI drum kit.
import type { Intent } from "../intents/intents";
import type { Hit } from "./hitDetector";

/** One example of a taught sound. Only these numbers are kept, never the recording. */
export type HitSound = Pick<Hit, "level" | "profile">;

/** A pad: which connection, channel (0 to 15) and note. */
export interface Pad {
  port: string;
  channel: number;
  note: number;
}

export interface HitTrigger {
  id: string;
  name: string;
  intent: Intent;
  /** One hit, or two quick ones. */
  times: 1 | 2;
  sounds: HitSound[];
  pad: Pad | null;
}

export interface HitLibrary {
  triggers: HitTrigger[];
  /** Hits from normal playing: anything that sounds like these is left alone. */
  playing: HitSound[];
}

export const EXAMPLES_WANTED = 8;
export const PLAYING_WANTED = 60;

/** A hit may be this much quieter than the quietest example. */
const QUIETER_DB = 8;
/** How much closer to the taught sound than to anything else. */
const CLEARLY = 0.8;
/** How far from the examples a hit may be, in dB per band: at least, and at most. */
const LIMITS = [5, 10] as const;
/** Two quick hits: this far apart in ms, with nothing like them just before. */
const QUICK = [90, 330] as const;
const ALONE_MS = 450;
/** The same trigger can't go off again sooner. */
const COOLDOWN_MS = 400;

/** How different two hits sound, in dB per band. */
export const distance = (a: HitSound, b: HitSound) => Math.sqrt(a.profile.reduce((sum, x, i) => sum + (x - b.profile[i]) ** 2, 0) / a.profile.length);
const nearest = (hit: HitSound, all: readonly HitSound[]) => Math.min(Infinity, ...all.map((s) => distance(hit, s)));

/** How different a hit may be from the examples: as different as they are from each other, and a bit more. */
export function limitOf(sounds: readonly HitSound[]): number {
  const apart = sounds.map((s) => nearest(s, sounds.filter((x) => x !== s))).filter(Number.isFinite);
  return Math.min(LIMITS[1], Math.max(LIMITS[0], 1.5 * Math.max(0, ...apart)));
}

/** The examples that belong together; a cough while teaching is left out. */
export function withoutOddOnes(sounds: readonly HitSound[]): HitSound[] {
  const typical = sounds.map((s) => sounds.reduce((sum, x) => sum + distance(s, x), 0) / Math.max(1, sounds.length - 1));
  const middle = [...typical].sort((a, b) => a - b)[sounds.length >> 1];
  return sounds.filter((_, i) => typical[i] <= Math.max(LIMITS[1], 2 * middle));
}

/** How often normal playing would set this trigger off, 0 to 1. */
export function mixUps(trigger: HitTrigger, playing: readonly HitSound[]): number {
  const limit = limitOf(trigger.sounds);
  return playing.length ? playing.filter((p) => nearest(p, trigger.sounds) <= limit).length / playing.length : 0;
}

export class HitTriggers {
  private library: HitLibrary = { triggers: [], playing: [] };
  private limits = new Map<string, number>();
  private readonly recent = new Map<string, number[]>();
  private readonly firedAt = new Map<string, number>();

  set(library: HitLibrary) {
    this.library = library;
    this.limits = new Map(library.triggers.map((t) => [t.id, limitOf(t.sounds)]));
  }

  /** The trigger that a sound belongs to, if any. */
  match(hit: HitSound): HitTrigger | null {
    const { triggers, playing } = this.library;
    const close = triggers
      .filter((t) => t.sounds.length && hit.level >= Math.min(...t.sounds.map((s) => s.level)) - QUIETER_DB)
      .map((t) => ({ t, d: nearest(hit, t.sounds) }))
      .sort((a, b) => a.d - b.d);
    const [best] = close;
    if (!best || best.d > this.limits.get(best.t.id)!) return null;
    const others = Math.min(nearest(hit, playing), ...triggers.filter((t) => t !== best.t).map((t) => nearest(hit, t.sounds)));
    return best.d < others * CLEARLY ? best.t : null;
  }

  matchPad(pad: Pad): HitTrigger | null {
    return this.library.triggers.find((t) => t.pad && t.pad.port === pad.port && t.pad.channel === pad.channel && t.pad.note === pad.note) ?? null;
  }

  /** A hit that belongs to `trigger`, at `at` ms. True if it goes off now. */
  fires(trigger: HitTrigger, at: number): boolean {
    const before = this.recent.get(trigger.id) ?? [];
    this.recent.set(trigger.id, [...before.slice(-2), at]);
    if (at - (this.firedAt.get(trigger.id) ?? -Infinity) < COOLDOWN_MS) return false;
    if (trigger.times === 2) {
      const first = before.at(-1);
      const earlier = before.at(-2);
      if (first === undefined || at - first < QUICK[0] || at - first > QUICK[1]) return false;
      if (earlier !== undefined && first - earlier < ALONE_MS) return false;
    }
    this.firedAt.set(trigger.id, at);
    return true;
  }
}
