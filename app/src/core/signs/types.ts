import type { Intent } from "../intents/intents";

export interface Landmark {
  x: number;
  y: number;
  z: number;
}

/** 63 numbers: 21 landmarks, normalized for position, size, roll and handedness. */
export type Feature = number[];

/** One hand shape of a sign. A sign's extra variants are its synonyms. */
export interface Variant {
  id: string;
  samples: Feature[];
}

export interface Sign {
  id: string;
  name: string;
  /** Names it had before, which Kazoo still understands. */
  aliases?: string[];
  intent: Intent;
  variants: Variant[];
}

/** The "just playing" sign: shapes recorded while drumming, which never trigger anything. */
export const REST_ID = "rest";

export const sampleCount = (sign: Sign) => sign.variants.reduce((n, v) => n + v.samples.length, 0);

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
