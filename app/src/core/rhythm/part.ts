// The layers of the piece Kazoo builds: a drum beat, a bass line, a riff, percussion. Each is one
// line of Strudel that loops until it is changed, and changing one leaves the others playing.
// Bass and riff notes are scale steps above the root of whatever chord is playing, so they follow
// the drummer's chords and are always in key.
import { isMeter, METER_BEATS, type Meter } from "../music/meter";
import { beatFor, DRUM_SOUNDS, INSTRUMENTS, kitName, type Instrument } from "../strudel/drums";
import { evaluate, eventsAt, type StrudelEvent } from "../strudel/evaluate";
import type { Role } from "../midi/contract";

export const PART_KINDS = ["drums", "percussion", "bass", "riff"] as const;
export type PartKind = (typeof PART_KINDS)[number];
export const PART_ROLE: Record<PartKind, Role> = { drums: "perc", percussion: "perc", bass: "rbass", riff: "riff" };

export interface Part {
  id: string;
  name: string;
  kind: PartKind;
  /** The time signature it was written in. */
  meter: Meter;
  /** Strudel; one cycle is one bar. */
  code: string;
  /** What was asked for when it was written; its words find the part again. */
  request: string;
  /** A plain beat: just these instruments. It is rewritten when the time signature changes. */
  kit?: Instrument[];
}

const stepsIn = (m: Meter) => 4 * METER_BEATS[m];
const isDrum = (k: PartKind) => PART_ROLE[k] === "perc";
const CHECK_BARS = 8;
const MAX_EVENTS = 96; // in one bar

/** Check a part from outside; throws with a reason the AI can act on. */
export function parsePart(raw: Record<string, unknown>, ctx: { id: string; meter: Meter; request: string }): Part {
  const kind = raw.kind as PartKind;
  if (!PART_KINDS.includes(kind)) throw new Error(`kind must be one of ${PART_KINDS.join(", ")}`);
  const code = String(raw.code ?? "").trim();
  if (!code) throw new Error("give the Strudel code");
  const name = String(raw.name ?? "").trim().slice(0, 40) || `new ${kind}`;
  const part: Part = { id: ctx.id, name, kind, meter: isMeter(raw.meter) ? raw.meter : ctx.meter, code, request: ctx.request };
  check(part);
  return part;
}

function check(p: Part) {
  const pattern = evaluate(p.code);
  const steps = stepsIn(p.meter);
  let total = 0;
  for (let bar = 0; bar < CHECK_BARS; bar++) {
    let inBar = 0;
    for (let s = 0; s < steps; s++) {
      const events = eventsAt(pattern, bar, s, steps);
      inBar += events.length;
      if (events.length > 16 || inBar > MAX_EVENTS) throw new Error("that is too many notes at once");
      for (const e of events) {
        if (isDrum(p.kind)) {
          if (!e.sound || !Object.hasOwn(DRUM_SOUNDS, e.sound)) throw new Error(`${e.sound ? `no sound called ${e.sound}` : "drums need s(...)"}; use ${Object.keys(DRUM_SOUNDS).join(", ")}`);
        } else if (e.n === undefined || !Number.isFinite(e.n) || e.n < -7 || e.n > 21) throw new Error("bass and riff notes need n(...) with scale steps from -7 to 21 (0 is the chord's root)");
      }
    }
    total += inBar;
  }
  if (!total) throw new Error("that pattern is silent");
}

/** A plain beat with these instruments. */
export function drumPart(kit: Instrument[], ctx: { id: string; meter: Meter; request: string }): Part {
  const sorted = INSTRUMENTS.filter((i) => kit.includes(i));
  return { id: ctx.id, name: kitName(sorted), kind: "drums", meter: ctx.meter, code: beatFor(sorted, ctx.meter), request: ctx.request, kit: sorted };
}

/** The part for another time signature: a plain beat is rewritten; anything else is cut to fit as it plays. */
export const inMeter = (p: Part, meter: Meter): Part => (p.kit && p.meter !== meter ? { ...p, meter, code: beatFor(p.kit, meter) } : p);

/** What a part plays in the 16th that is `rel` 16ths after it began, in time signature `meter`. */
export function partEvents(p: Part, rel: number, meter: Meter): StrudelEvent[] {
  const bar = stepsIn(meter);
  const own = stepsIn(p.meter);
  // In a shorter bar the end is cut off; in a longer one the beginning comes round again.
  const at = (rel % bar) % own;
  return eventsAt(compiled(p), Math.floor(rel / bar), at, own).filter((e) => (rel % bar) + e.offset < bar);
}

const patterns = new WeakMap<Part, ReturnType<typeof evaluate>>();
function compiled(p: Part) {
  let pattern = patterns.get(p);
  if (!pattern) patterns.set(p, (pattern = evaluate(p.code)));
  return pattern;
}

// ---- parts saved before they were Strudel ----

interface OldPart extends Omit<Part, "code"> {
  bars: number;
  notes: { bar: number; step: number; length: number; velocity: number; tone?: number; drum?: string }[];
}
const OLD_DRUMS: Record<string, string> = { clap: "cp", tambourine: "tb", shaker: "sh" };

/** A saved part (kept, or on a sign) as Strudel. */
export function upgradePart(p: Part | OldPart): Part {
  if ("code" in p) return p;
  const { bars, notes, ...rest } = p;
  const steps = stepsIn(p.meter);
  const bar = (b: number) => {
    const cells: string[] = Array.from({ length: steps }, () => "~");
    for (let s = 0; s < steps; s++) {
      const here = notes.filter((n) => n.bar === b + 1 && n.step === s + 1);
      if (!here.length) continue;
      const names = here.map((n) => (n.drum ? (OLD_DRUMS[n.drum] ?? n.drum) : String(n.tone! - 1)));
      cells[s] = names.length > 1 ? `[${names.join(",")}]` : names[0];
      const end = Math.min(steps, s + Math.max(...here.map((n) => n.length)));
      for (let k = s + 1; k < end && !notes.some((n) => n.bar === b + 1 && n.step === k + 1); k++) cells[k] = "_";
    }
    return `[${cells.join(" ")}]`;
  };
  return { ...rest, code: `${p.kind === "percussion" ? "s" : "n"}("<${Array.from({ length: bars }, (_, b) => bar(b)).join(" ")}>")` };
}

// ---- the library of parts someone chose to keep ----

const KIND_WORDS: [RegExp, PartKind][] = [
  [/\bbass\b(?! drum)/, "bass"],
  [/\b(?:riff|melody|lead|lick|hook|arpeggio|stabs?)\b/, "riff"],
  [/\b(?:drums?|beat|kit)\b/, "drums"],
  [/\b(?:percussion|clap|claps|tambourine|conga|congas|shaker)\b/, "percussion"],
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

