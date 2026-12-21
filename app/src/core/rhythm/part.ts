// Parts Kazoo writes on request: a few bars of bass, riff or percussion on a 16th-note grid.
// Notes are scale steps above the root of whatever chord is playing, so a part follows the
// drummer's chords and is always in key. Data only: checked here before anything plays.
import { isMeter, METER_BEATS, METERS, type Meter } from "../music/meter";
import type { Pattern, Step } from "./player";

export const PART_KINDS = ["bass", "riff", "percussion"] as const;
export type PartKind = (typeof PART_KINDS)[number];

export const PART_DRUMS = { clap: 39, tambourine: 54, conga_slap: 62, conga_high: 63, conga_low: 64, cabasa: 69, shaker: 70 } as const;
export type PartDrum = keyof typeof PART_DRUMS;

export interface PartNote {
  bar: number; // from 1
  step: number; // 16th in the bar, from 1
  length: number; // in 16ths
  velocity: number;
  /** Bass and riff: 1 = the chord's root, 3 = its third, 8 = the octave, up to 15. */
  tone?: number;
  drum?: PartDrum;
}

export interface Part {
  id: string;
  name: string;
  kind: PartKind;
  meter: Meter;
  bars: number;
  notes: PartNote[];
  /** What was asked for when it was written; its words find the part again. */
  request: string;
}

export const MAX_PART_BARS = 4;
export const MAX_PART_NOTES = 96;
const stepsIn = (m: Meter) => 4 * METER_BEATS[m];

function whole(v: unknown, lo: number, hi: number, what: string, fallback?: number): number {
  const n = v === undefined || v === null ? fallback : Number(v);
  if (n === undefined || !Number.isInteger(n) || n < lo || n > hi) throw new Error(`${what} must be a whole number from ${lo} to ${hi}`);
  return n;
}

/** Check a part from outside; throws with a reason the AI can act on. */
export function parsePart(raw: Record<string, unknown>, ctx: { id: string; meter: Meter; request: string }): Part {
  const kind = raw.kind as PartKind;
  if (!PART_KINDS.includes(kind)) throw new Error(`kind must be one of ${PART_KINDS.join(", ")}`);
  const meter = isMeter(raw.meter) ? raw.meter : ctx.meter;
  const bars = whole(raw.bars, 1, MAX_PART_BARS, "bars", 1);
  if (!Array.isArray(raw.notes) || !raw.notes.length || raw.notes.length > MAX_PART_NOTES) throw new Error(`give 1 to ${MAX_PART_NOTES} notes`);
  const notes = raw.notes.map((x: Record<string, unknown>): PartNote => {
    const note = {
      bar: whole(x?.bar, 1, bars, "bar", 1),
      step: whole(x?.step, 1, stepsIn(meter), `step in ${meter}`),
      length: whole(x?.length, 1, 64, "length", 1),
      velocity: whole(x?.velocity, 1, 127, "velocity", 85),
    };
    if (kind !== "percussion") return { ...note, tone: whole(x?.tone, 1, 15, "tone") };
    if (!Object.hasOwn(PART_DRUMS, String(x?.drum))) throw new Error(`drum must be one of ${Object.keys(PART_DRUMS).join(", ")}`);
    return { ...note, drum: x.drum as PartDrum };
  });
  const name = String(raw.name ?? "").trim().slice(0, 40) || `new ${kind}`;
  return { id: ctx.id, name, kind, meter, bars, notes, request: ctx.request };
}

/** What the player needs. In another time signature each bar is cut short, or ends in a rest. */
export function toPattern(p: Part): Pattern {
  const steps = Object.fromEntries(
    METERS.map((m) => [
      m,
      p.notes.filter((n) => n.step <= stepsIn(m)).map((n): Step => ({
        s: (n.bar - 1) * stepsIn(m) + n.step - 1,
        v: n.velocity,
        len: n.length,
        ...(n.drum ? { n: PART_DRUMS[n.drum] } : { scale: n.tone! - 1 }),
      })),
    ]),
  ) as Record<Meter, Step[]>;
  return { name: p.name, role: ({ bass: "rbass", riff: "riff", percussion: "perc" } as const)[p.kind], bars: p.bars, steps };
}

// ---- the library of parts someone chose to keep ----

const KIND_WORDS: [RegExp, PartKind][] = [
  [/\bbass\b/, "bass"],
  [/\b(?:riff|melody|lead|lick|hook|arpeggio)\b/, "riff"],
  [/\b(?:percussion|beat|clap|claps|tambourine|conga|congas|shaker)\b/, "percussion"],
];
export const FROM_SCRATCH = /\b(?:from scratch|brand new|new|another|different|write)\b/;
const DULL = new Set("a an the my that this some kind of me give play put bring in add start us please can you could for with on over it and line part groove again one i want".split(" "));
const words = (t: string) => t.toLowerCase().replace(/[^a-z0-9 ]/g, " ").split(/\s+/).filter((w) => w && !DULL.has(w));

export const kindIn = (t: string) => KIND_WORDS.find(([re]) => re.test(t.toLowerCase()))?.[1];

/** The kept part a request describes: right kind, and every word that matters is in its name or request. Newest wins. */
export function findKept(kept: readonly Part[], request: string): Part | undefined {
  const kind = kindIn(request);
  if (!kind || FROM_SCRATCH.test(request.toLowerCase())) return undefined;
  const wanted = words(request);
  return [...kept].reverse().find((p) => p.kind === kind && wanted.every((w) => [...words(p.name), ...words(p.request), ...words(p.kind)].includes(w)));
}
