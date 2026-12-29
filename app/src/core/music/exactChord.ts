// Chords chosen note by note, on the small keyboard in Train.
import { chordScale, noteName, TONICS, type Chord, type ChordChange } from "./theory";

/** These notes (MIDI numbers), whatever the key. */
export interface ExactNotes {
  notes: readonly number[];
  /** What the bass plays: a pitch class, null for nothing, or, when left out, the chord's root. */
  bass?: number | null;
}

export const MAX_NOTES = 10;

/** What chords are called, by the notes above the root. The plainest first. */
const SHAPES: readonly (readonly [string, readonly number[]])[] = [
  ["", [0, 4, 7]], ["m", [0, 3, 7]], ["7", [0, 4, 7, 10]], ["maj7", [0, 4, 7, 11]], ["m7", [0, 3, 7, 10]],
  ["sus4", [0, 5, 7]], ["sus2", [0, 2, 7]], ["dim", [0, 3, 6]], ["aug", [0, 4, 8]], ["6", [0, 4, 7, 9]], ["m6", [0, 3, 7, 9]],
  ["m7b5", [0, 3, 6, 10]], ["dim7", [0, 3, 6, 9]], ["mMaj7", [0, 3, 7, 11]], ["7sus4", [0, 5, 7, 10]],
  ["add9", [0, 2, 4, 7]], ["m(add9)", [0, 2, 3, 7]], ["9", [0, 2, 4, 7, 10]], ["maj9", [0, 2, 4, 7, 11]], ["m9", [0, 2, 3, 7, 10]], ["6/9", [0, 2, 4, 7, 9]],
  ["7", [0, 4, 10]], ["maj7", [0, 4, 11]], ["m7", [0, 3, 10]], ["(5)", [0, 7]],
];

const pc = (n: number) => ((n % 12) + 12) % 12;
const above = (notes: readonly number[], root: number) => [...new Set(notes.map((n) => pc(n - root)))].sort((a, b) => a - b);
const sameNotes = (a: readonly number[], b: readonly number[]) => a.length === b.length && a.every((x, i) => x === b[i]);

/** The chord these notes make: its name, and the root the bass and the written parts follow. */
export function exactChord({ notes }: ExactNotes): Chord {
  const sorted = [...notes].sort((a, b) => a - b);
  const lowest = pc(sorted[0]);
  const on = (root: number, name: string): Chord => ({ name, numeral: name, rootPc: root, pitchClasses: above(sorted, root).map((i) => pc(root + i)) });
  const classes = above(sorted, 0);
  if (classes.length === 1) return on(lowest, noteName(sorted[0]));
  const roots = [lowest, ...classes.filter((c) => c !== lowest)];
  for (const root of roots) {
    const shape = SHAPES.find(([, intervals]) => sameNotes(intervals, above(sorted, root)));
    if (shape) return on(root, `${TONICS[root]}${shape[0]}${root === lowest ? "" : `/${TONICS[lowest]}`}`);
  }
  return on(lowest, above(sorted, lowest).map((i) => TONICS[pc(lowest + i)]).join(" "));
}

/** The same notes with a modifier's change: the third, the fifth or the seventh moves, and the rest stays. */
export function changeNotes(exact: ExactNotes, change: ChordChange): ExactNotes {
  const { rootPc } = exactChord(exact);
  const { notes } = exact;
  const has = (interval: number) => notes.some((n) => pc(n - rootPc) === interval);
  const move = (...moves: [from: number, to: number][]) => {
    const moved = notes.map((n) => n + (moves.map(([from, to]) => (pc(n - rootPc) === from ? to - from : 0)).find(Boolean) ?? 0));
    return { ...exact, notes: [...new Set(moved)].sort((a, b) => a - b) };
  };
  switch (change) {
    case "swap": return changeNotes(exact, has(3) ? "major" : "minor");
    case "minor": return move([4, 3]);
    case "major": return move([3, 4], [6, 7]);
    case "augmented": return move([3, 4], [7, 8]);
    case "diminished": return move([4, 3], [7, 6]);
    case "seventh": {
      if (has(10) || has(11)) return exact;
      const root = [...notes].sort((a, b) => a - b).find((n) => pc(n - rootPc) === 0)!;
      return { ...exact, notes: [...notes, root + 10].sort((a, b) => a - b) };
    }
  }
}

/** Semitones to the nth scale note above the root: a major or minor scale, bent to the chord's own notes. */
export function exactScale({ pitchClasses, rootPc }: Chord, n: number): number {
  const intervals = above(pitchClasses, rootPc);
  const plain = chordScale(intervals.includes(3) && !intervals.includes(4) ? "minor" : "major", 0, n);
  if (![2, 4, 6].includes(((n % 7) + 7) % 7)) return plain;
  return [plain, plain - 1, plain + 1].find((x) => intervals.includes(pc(x))) ?? plain;
}
