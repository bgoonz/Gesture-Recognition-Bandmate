import type { Intent } from "../intents/intents";
import type { Change } from "./modifiers";
import { isTwoHanded, type MotionTake } from "./motion/frames";

export interface Landmark {
  x: number;
  y: number;
  z: number;
}

/** 63 numbers: 21 landmarks, normalized for position, size, roll and handedness. Two hands: both, and their distance. */
export type Feature = number[];
export const ONE_HAND = 63;

/** One way of showing a sign, held still or moving, as it was recorded. A sign's extra variants are its synonyms. */
export interface Variant {
  id: string;
  /** Held shape: one feature per recorded frame. Empty for a movement. */
  samples: Feature[];
  /**
   * Present on a movement: one entry per recorded take. On the "just playing" sign these are
   * stretches of ordinary drumming, used to keep movements from firing while you play.
   */
  takes?: MotionTake[];
}

/** This variant is a movement (it may not have any takes yet). */
export const isMovement = (v: Variant) => v.takes !== undefined && v.samples.length === 0;

/** A move that starts from a sign and changes what the sign does. */
export interface Modifier {
  id: string;
  change: Change;
  takes: MotionTake[];
  /** Leaving the sign the ordinary way, back to drumming: moves that must not set it off. */
  leaving: MotionTake[];
  /** It also works on every other sign of the same kind (all chord signs, all rhythm signs). */
  shared: boolean;
}

export interface Sign {
  id: string;
  name: string;
  /** Names it had before, which Kazoo still understands. */
  aliases?: string[];
  intent: Intent;
  variants: Variant[];
  modifiers?: Modifier[];
}

/** This way of making the sign was recorded with both hands. */
export const usesBothHands = (v: Variant) => (v.samples.length ? v.samples[0].length > ONE_HAND : !!v.takes?.length && isTwoHanded(v.takes[0].frames));

/** The "just playing" sign: shapes recorded while drumming, which never trigger anything. */
export const REST_ID = "rest";

/** Held-shape samples plus movement takes: zero means the sign hasn't been taught. */
export const sampleCount = (sign: Sign) => sign.variants.reduce((n, v) => n + v.samples.length + (v.takes?.length ?? 0), 0);

export const newId = (prefix: string) => `${prefix}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

export const restSign = (): Sign => ({ id: REST_ID, name: "Just playing", intent: { type: "NONE" }, variants: [{ id: "v1", samples: [] }] });

/** The built-in "Stop" sign: pauses everything the app is playing; made again, it carries on. */
export const STOP_ID = "stop";
export const stopSign = (): Sign => ({ id: STOP_ID, name: "Stop", intent: { type: "PAUSE" }, variants: [{ id: "v1", samples: [] }] });

/** The two signs every vocabulary has, which can't be deleted or given another action. */
export const isBuiltIn = (id: string) => id === REST_ID || id === STOP_ID;

/** MediaPipe's 21-point hand topology (same as HandLandmarker.HAND_CONNECTIONS). */
export const HAND_CONNECTIONS: [number, number][] = [
  [0, 1], [1, 2], [2, 3], [3, 4], [0, 5], [5, 6], [6, 7], [7, 8], [5, 9], [9, 10], [10, 11],
  [11, 12], [9, 13], [13, 14], [14, 15], [15, 16], [13, 17], [0, 17], [17, 18], [18, 19], [19, 20],
];
