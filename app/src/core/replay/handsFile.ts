// A recording of hands for testing recognition: where the 21 points of each hand were in every
// camera picture, and what the player was asked to do when. No pictures, ever. It carries the
// signs and settings it was made with, so it can be replayed later exactly as it was played.
import type { HandReading } from "../signs/features";
import type { Settings } from "../settings";
import { REST_ID, type Sign } from "../signs/types";
import { withRest } from "../vocab/vocabulary";

/** A stretch of the recording, in ms from its start. */
export interface Span {
  from: number;
  to: number;
}
/** The player was asked to make this sign once. */
export interface Cue extends Span {
  name: string;
  /** Made with the hand still before and after, so the sign can be learned from it. */
  plain?: boolean;
}

export interface HandsFrame {
  t: number;
  /** x, y, z of each point in turn, in ten-thousandths of the picture. */
  hands: { side: string; lm: number[] }[];
}

export type ReadingSettings = Pick<Settings, "dwell" | "strict" | "motion" | "bothHands">;

export interface HandsFile {
  kind: "bandmate-hands";
  version: 1;
  recordedAt: string;
  camera: { width: number; height: number };
  settings: ReadingSettings;
  signs: Sign[];
  cues: Cue[];
  /** Ordinary playing, in which nothing may fire. */
  playing: Span[];
  frames: HandsFrame[];
  /** For a recording kept as an automated test: it must do at least this well. */
  expected?: { hits: number; falseTriggers: number };
}

const SCALE = 10_000;
const POINTS = 21;

export const packHands = (t: number, readings: HandReading[]): HandsFrame => ({
  t: Math.round(t),
  hands: readings.map(({ lm, handedness }) => ({ side: handedness, lm: lm.flatMap((p) => [p.x, p.y, p.z].map((v) => Math.round(v * SCALE))) })),
});

export const unpackHands = (f: HandsFrame): HandReading[] =>
  f.hands.map(({ side, lm }) => ({ handedness: side, lm: Array.from({ length: POINTS }, (_, i) => ({ x: lm[i * 3] / SCALE, y: lm[i * 3 + 1] / SCALE, z: lm[i * 3 + 2] / SCALE })) }));

/** Throws, saying what is wrong, when it isn't a recording of hands. */
export function parseHands(json: unknown): HandsFile {
  const f = json as HandsFile;
  if (f?.kind !== "bandmate-hands") throw new Error("not a recording of hands");
  if (f.version !== 1) throw new Error(`made by a newer version of Bandmate (format ${f.version})`);
  if (!f.frames?.length || !f.camera?.height || !Array.isArray(f.cues) || !Array.isArray(f.playing) || !f.settings) throw new Error("the recording is incomplete");
  if (f.frames.some((x) => x.hands.some((h) => h.lm.length !== POINTS * 3))) throw new Error("the recording is damaged");
  return { ...f, signs: withRest(f.signs ?? []) };
}

export const restOf = (signs: Sign[]) => signs.find((s) => s.id === REST_ID)!;
