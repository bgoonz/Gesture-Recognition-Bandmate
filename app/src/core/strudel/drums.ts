// The drum kit: Strudel's sound names, what people call them, and a plain beat for any set of
// instruments in any time signature. The beat needs no AI, so it is instant and works offline.
import { METER_BEATS, PULSES, type Meter } from "../music/meter";

/** Strudel sound name → General MIDI drum note. */
export const DRUM_SOUNDS: Record<string, number> = {
  bd: 36, sd: 38, rim: 37, cp: 39, hh: 42, oh: 46, lt: 45, mt: 47, ht: 50, cr: 49, rd: 51, cb: 56, tb: 54, sh: 70, cabasa: 69,
  conga_slap: 62, conga_high: 63, conga_low: 64,
};

export const INSTRUMENTS = ["kick", "snare", "hi-hats", "open hat", "clap", "rim", "toms", "crash", "ride", "cowbell", "tambourine", "shaker", "congas"] as const;
export type Instrument = (typeof INSTRUMENTS)[number];
export const BASIC_KIT: Instrument[] = ["kick", "snare", "hi-hats"];

// Longer names first: "open hat" before "hat". Written for words with punctuation removed.
const SPOKEN: [RegExp, Instrument][] = [
  [/\bopen (?:hi )?hats?\b/, "open hat"],
  [/\b(?:closed )?(?:hi ?hats?|high hats?|hats?)\b/, "hi-hats"],
  [/\b(?:kick drums?|bass drums?|kicks?)\b/, "kick"],
  [/\bsnares?(?: drums?)?\b/, "snare"],
  [/\b(?:hand ?)?claps?\b/, "clap"],
  [/\brim ?(?:shots?|clicks?)?\b/, "rim"],
  [/\btom ?toms?\b|\btoms?\b/, "toms"],
  [/\bcrash(?:es)?(?: cymbals?)?\b/, "crash"],
  [/\bride(?: cymbals?)?\b/, "ride"],
  [/\bcow ?bells?\b/, "cowbell"],
  [/\btambourines?\b/, "tambourine"],
  [/\bshakers?\b/, "shaker"],
  [/\bcong\w*\b/, "congas"],
];

/** The instruments a sentence names, and the sentence without them. */
export function instrumentsIn(t: string): { found: Instrument[]; rest: string } {
  const found: Instrument[] = [];
  let rest = t;
  for (const [re, name] of SPOKEN) {
    if (!re.test(rest)) continue;
    rest = rest.replace(new RegExp(re.source, "g"), " ");
    found.push(name);
  }
  return { found: INSTRUMENTS.filter((i) => found.includes(i)), rest };
}

/** One bar of eighths: `sound` where `on` says so, rests elsewhere. */
const eighths = (count: number, sound: string, on: (e: number) => boolean) => Array.from({ length: count }, (_, e) => (on(e) ? sound : "~")).join(" ");

function line(i: Instrument, meter: Meter): string {
  const count = METER_BEATS[meter] * 2;
  const pulses = PULSES[meter].map((p) => p * 2);
  const back = pulses.filter((_, k) => (meter === "3/4" ? k > 0 : k % 2 === 1)); // backbeats
  const front = pulses.filter((e) => !back.includes(e));
  const accents = `.velocity("${Array.from({ length: count }, (_, e) => (pulses.includes(e) ? 1 : 0.6)).join(" ")}")`;
  switch (i) {
    case "kick": return `s("${eighths(count, "bd", (e) => front.includes(e) || (meter === "4/4" && e === 5))}")`;
    case "snare": return `s("${eighths(count, "sd", (e) => back.includes(e))}")`;
    case "hi-hats": return `s("hh*${count}")${accents}`;
    case "open hat": return `s("${eighths(count, "oh", (e) => e === count - 1)}")`;
    case "clap": return `s("${eighths(count, "cp", (e) => back.includes(e))}")`;
    case "rim": return `s("${eighths(count, "rim", (e) => e === 3 || e === 6)}")`;
    case "toms": return `s("<~ ~ ~ [${"~ ".repeat(count - 2)}[ht mt] [lt lt]]>")`; // a fill every fourth bar
    case "crash": return `s("<cr ~ ~ ~>")`;
    case "ride": return `s("rd*${count}")${accents}`;
    case "cowbell": return `s("${eighths(count, "cb", (e) => pulses.includes(e))}").gain(.8)`;
    case "tambourine": return `s("${eighths(count, "tb", (e) => back.includes(e))}")`;
    case "shaker": return `s("sh*${count * 2}").velocity("[.9 .4 .65 .4]*${count / 2}")`;
    case "congas": return `s("${Array.from({ length: count }, (_, e) => (front.includes(e) ? "conga_low" : back.includes(e) ? "conga_slap" : e >= count - 1 ? "[conga_high conga_high]" : e % 2 ? "conga_high" : "~")).join(" ")}")`;
  }
}

/** A plain beat for exactly these instruments, as Strudel. */
export const beatFor = (kit: readonly Instrument[], meter: Meter) => `stack(\n${kit.map((i) => `  ${line(i, meter)}`).join(",\n")}\n)`;

export const kitName = (kit: readonly Instrument[]) => `drums (${kit.join(", ")})`;
