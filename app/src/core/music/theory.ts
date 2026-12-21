// Minimal music theory: key + scale degree -> chord, smooth voice leading, bass register.

export const TONICS = ["C", "C#", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"] as const;
export type Tonic = (typeof TONICS)[number];
export type Mode = "major" | "minor";

const SCALES: Record<Mode, number[]> = {
  major: [0, 2, 4, 5, 7, 9, 11],
  minor: [0, 2, 3, 5, 7, 8, 10], // natural minor
};

export const ROMAN = ["I", "II", "III", "IV", "V", "VI", "VII"] as const;

export interface Chord {
  name: string; // e.g. "Em7"
  numeral: string; // e.g. "ii"
  pitchClasses: number[];
  rootPc: number;
}

const pc = (n: number) => ((n % 12) + 12) % 12;

export function noteName(midi: number): string {
  return TONICS[pc(midi)] + (Math.floor(midi / 12) - 1);
}

export function tonicPitchClass(tonic: string): number {
  const i = (TONICS as readonly string[]).indexOf(tonic);
  if (i < 0) throw new Error(`Unknown tonic ${tonic}`);
  return i;
}

/** Diatonic chord on a scale degree (0 = I). */
export function diatonicChord(tonic: string, mode: Mode, degree: number, { sevenths = false } = {}): Chord {
  const scale = SCALES[mode];
  const tpc = tonicPitchClass(tonic);
  const pcs: number[] = [];
  for (let i = 0; i < (sevenths ? 4 : 3); i++) {
    const step = degree + i * 2;
    pcs.push(tpc + scale[step % 7] + 12 * Math.floor(step / 7));
  }
  const third = pcs[1] - pcs[0];
  const fifth = pcs[2] - pcs[0];
  let quality = third === 4 ? "" : "m";
  if (third === 3 && fifth === 6) quality = "dim";
  let suffix = quality;
  if (sevenths) {
    const seventh = pcs[3] - pcs[0];
    if (quality === "" && seventh === 11) suffix = "maj7";
    else if (quality === "" && seventh === 10) suffix = "7";
    else if (quality === "m") suffix = "m7";
    else if (quality === "dim") suffix = "m7b5";
  }
  let numeral: string = ROMAN[degree];
  if (quality !== "") numeral = numeral.toLowerCase();
  if (quality === "dim") numeral += "°";
  return { name: TONICS[pc(pcs[0])] + suffix, numeral, pitchClasses: pcs.map(pc), rootPc: pc(pcs[0]) };
}

/** A major or minor chord on any root, whatever the key ("D", "Bm", "Gmaj7"). */
export function namedChord(rootPc: number, quality: Mode, { sevenths = false } = {}): Chord {
  const root = pc(rootPc);
  const third = quality === "major" ? 4 : 3;
  const intervals = sevenths ? [0, third, 7, quality === "major" ? 11 : 10] : [0, third, 7];
  const name = TONICS[root] + (quality === "major" ? (sevenths ? "maj7" : "") : sevenths ? "m7" : "m");
  return { name, numeral: name, pitchClasses: intervals.map((i) => pc(root + i)), rootPc: root };
}

/**
 * A voicing near the previous one (smooth voice leading) inside [low, high]: every
 * placement is tried, scored by movement from the previous voicing plus a pull to the center.
 */
export function voiceLead(
  pitchClasses: number[],
  previous: number[] | null,
  { low = 52, high = 76, center = 64, maxSpan = 14 } = {},
): number[] {
  const options = pitchClasses.map((p) => {
    const list: number[] = [];
    for (let n = low; n <= high; n++) if (pc(n) === p) list.push(n);
    return list;
  });
  let best: number[] | null = null;
  let bestCost = Infinity;
  const walk = (i: number, acc: number[]) => {
    if (i === options.length) {
      const v = [...acc].sort((a, b) => a - b);
      if (new Set(v).size !== v.length || v[v.length - 1] - v[0] > maxSpan) return;
      const mean = v.reduce((a, b) => a + b, 0) / v.length;
      const move = previous?.length ? v.reduce((s, n) => s + Math.min(...previous.map((p) => Math.abs(p - n))), 0) : 0;
      const cost = move + 0.5 * Math.abs(mean - center);
      if (cost < bestCost) {
        bestCost = cost;
        best = v;
      }
      return;
    }
    for (const n of options[i]) walk(i + 1, [...acc, n]);
  };
  walk(0, []);
  return best ?? pitchClasses.map((p) => center + pc(p - center)).sort((a, b) => a - b);
}

/** Semitones from a chord's root to the nth note of the key's scale above it (0 = the root, 2 = its third, 7 = the octave). */
export function chordScale(mode: Mode, degree: number, n: number): number {
  const at = (i: number) => SCALES[mode][i % 7] + 12 * Math.floor(i / 7);
  return at(degree + n) - at(degree);
}

/** Root in a bass register (MIDI 28..39). */
export function bassNote(rootPc: number, low = 28): number {
  return low + pc(rootPc - low);
}
