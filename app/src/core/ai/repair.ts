// Second chances for a command that wasn't understood: fix likely mishearings, and failing
// that, name the nearest command.
const MISHEARD: Record<string, string> = { base: "bass", basses: "bass", conga: "congas", cord: "chord", chords: "chords", cards: "chords", temple: "tempo", shaken: "shaker", chaker: "shaker", drowned: "drone", drown: "drone", loader: "louder", writer: "brighter" };
const WORDS = ["shaker", "congas", "arpeggio", "chord", "chords", "progression", "drone", "louder", "quieter", "softer", "brighter", "darker", "reverb", "tempo", "faster", "slower", "metronome", "intensity", "brightness", "movement", "rhythm", "seventh", "everything"];

/** A few things to say, for hints and "did you mean". */
export const EXAMPLES = [
  "bring in the congas", "add the shaker", "start the bass", "play a one four five", "play a chord progression", "go to the four chord", "drone on",
  "louder", "darker", "more space", "tempo 100", "a bit faster", "switch to 6/8", "key of E minor", "seventh chords on", "just the congas",
  "drop out for four bars", "come back in", "build over eight bars", "fade out", "put that on sign one", "add my chords", "stop everything", "undo",
];

export function distance(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    row = next;
  }
  return row[b.length];
}

const fix = (w: string) => MISHEARD[w] ?? (w.length < 5 || WORDS.includes(w) ? w : (WORDS.find((x) => distance(w, x) <= (w.length > 7 ? 2 : 1)) ?? w));

/** The sentence with likely mishearings corrected. */
export const repair = (t: string) => t.split(" ").map(fix).join(" ");

const DULL = new Set(["the", "a", "to", "on", "in", "my", "me", "of", "for", "that", "it", "and", "please", "can", "you"]);

/** The known command that shares the most words with what was said, if any does. */
export function nearestCommand(raw: string): string | null {
  const said = repair(raw.toLowerCase().replace(/[^a-z0-9/ ]/g, " ")).split(/\s+/).filter((w) => w && !DULL.has(w));
  let best: string | null = null;
  let most = 0;
  for (const e of EXAMPLES) {
    const score = e.toLowerCase().split(" ").filter((w) => !DULL.has(w) && said.includes(w)).length;
    if (score > most) [best, most] = [e, score];
  }
  return best;
}
