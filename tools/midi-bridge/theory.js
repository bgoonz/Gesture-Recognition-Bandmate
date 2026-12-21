// Minimal music theory for the bandmate: key + Roman numeral -> MIDI notes.
// No dependencies so the test page runs without a build step.

const NOTE_NAMES = ["C", "C#", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"];

export const TONICS = NOTE_NAMES;

// Semitone offsets of each scale degree.
const SCALES = {
  major: [0, 2, 4, 5, 7, 9, 11],
  minor: [0, 2, 3, 5, 7, 8, 10], // natural minor
};

const NUMERALS = ["I", "II", "III", "IV", "V", "VI", "VII"];

export function noteName(midi) {
  return NOTE_NAMES[((midi % 12) + 12) % 12] + (Math.floor(midi / 12) - 1);
}

export function tonicPitchClass(tonic) {
  const pc = NOTE_NAMES.indexOf(tonic);
  if (pc < 0) throw new Error(`Unknown tonic ${tonic}`);
  return pc;
}

/**
 * Diatonic chord on a scale degree.
 * @param {string} tonic  e.g. "C"
 * @param {"major"|"minor"} mode
 * @param {number} degree 0..6 (0 = I)
 * @param {{sevenths?: boolean}} opts
 * @returns {{ name: string, numeral: string, pitchClasses: number[], rootPc: number }}
 */
export function diatonicChord(tonic, mode, degree, { sevenths = false } = {}) {
  const scale = SCALES[mode];
  const tpc = tonicPitchClass(tonic);
  const size = sevenths ? 4 : 3;
  const pcs = [];
  for (let i = 0; i < size; i++) {
    const step = degree + i * 2;
    const octave = Math.floor(step / 7);
    pcs.push(tpc + scale[step % 7] + 12 * octave);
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
  let numeral = NUMERALS[degree];
  if (quality !== "") numeral = numeral.toLowerCase();
  if (quality === "dim") numeral += "°";
  return {
    name: NOTE_NAMES[pcs[0] % 12] + suffix,
    numeral,
    pitchClasses: pcs.map((p) => p % 12),
    rootPc: pcs[0] % 12,
  };
}

/**
 * Pick a voicing near the previous one (smooth voice leading), inside [low, high].
 * Each chord tone is placed at the octave closest to the matching previous voice.
 */
export function voiceLead(pitchClasses, previous, { low = 52, high = 76, center = 64, maxSpan = 14 } = {}) {
  // Every placement of each chord tone inside [low, high].
  const options = pitchClasses.map((pc) => {
    const list = [];
    for (let n = low; n <= high; n++) if (((n % 12) + 12) % 12 === pc) list.push(n);
    return list;
  });
  let best = null;
  let bestCost = Infinity;
  const walk = (i, acc) => {
    if (i === options.length) {
      const v = [...acc].sort((a, b) => a - b);
      if (new Set(v).size !== v.length) return;
      if (v[v.length - 1] - v[0] > maxSpan) return; // keep it a close, pad-like voicing
      const mean = v.reduce((a, b) => a + b, 0) / v.length;
      // Movement from the previous voicing (each note to its nearest previous note),
      // plus a gentle pull to the center so progressions don't drift up or down.
      const move = previous && previous.length
        ? v.reduce((s, n) => s + Math.min(...previous.map((p) => Math.abs(p - n))), 0)
        : 0;
      const cost = move + 0.5 * Math.abs(mean - center);
      if (cost < bestCost) { bestCost = cost; best = v; }
      return;
    }
    for (const n of options[i]) walk(i + 1, [...acc, n]);
  };
  walk(0, []);
  // Fallback: plain close voicing above the center if the constraints found nothing.
  return best ?? pitchClasses.map((pc) => center + ((pc - (center % 12) + 12) % 12)).sort((a, b) => a - b);
}

/** Root in a bass register (E1..D#2 region, MIDI 28..39). */
export function bassNote(rootPc, low = 28) {
  return low + ((rootPc - (low % 12) + 12) % 12);
}
