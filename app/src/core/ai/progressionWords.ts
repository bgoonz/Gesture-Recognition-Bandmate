// Finds a chord progression in a spoken sentence: "one four five", "1-5-6-4, two bars each",
// "a twelve bar blues", or just "a chord progression".
import type { ProgressionName } from "../music/progression";
import type { ToolCall } from "./tools";

export const DEGREE: Record<string, number> = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, i: 1, ii: 2, iii: 3, iv: 4, v: 5, vi: 6, vii: 7,
  "1": 1, "2": 2, "3": 3, "4": 4, "5": 5, "6": 6, "7": 7,
};
/** Degrees as recognizers misspell them; only believed between two real ones ("won" also at the end). */
const SOUNDS_LIKE: Record<string, number> = { won: 1, to: 2, too: 2, for: 4, sex: 6 };
const BETWEEN = new Set(["then", "and", "the", "dash", "chord"]);
const NAMES: [RegExp, ProgressionName][] = [
  [/\b(?:(?:12|twelve) bar )?blues\b/, "blues"],
  [/\b(?:fifties|50s|50 s|doo wop)\b/, "fifties"],
  [/\bpop\b(?= (?:chord )?(?:progression|chords))/, "pop"],
  [/\bfolk\b(?= (?:chord )?(?:progression|chords))/, "folk"],
  [/\bjazz\b(?= (?:chord )?(?:progression|chords))/, "jazz"],
];
const COUNT = "(\\d|one|two|three|four|five|six|seven|eight)";
const BARS_EACH = new RegExp(`\\b(?:for )?${COUNT} (?:bars?|measures?) (?:each|apiece|per chord|a chord|on each(?: chord)?)\\b`);
const MENTION = /\b(?:chord progressions?|progressions?|some chords|chord changes)\b/;
const STOP = /\b(?:stop|end|kill|drop|cut|lose|no more)(?: (?:the|that|this|those|playing|chord))* (?:progression|chords|changes)\b/;

const call = (args: Record<string, unknown>): ToolCall => ({ name: "play_progression", args });

/** The longest run of three or more degrees, as word positions. */
function degreeRun(words: string[], minLength: number) {
  let best: { from: number; to: number; degrees: number[] } | null = null;
  for (let from = 0; from < words.length; from++) {
    if (!DEGREE[words[from]]) continue;
    const degrees = [DEGREE[words[from]]];
    let to = from;
    for (let k = from + 1; k < words.length; k++) {
      const w = words[k];
      if (DEGREE[w]) degrees.push(DEGREE[w]);
      else if (BETWEEN.has(w) || (w === "to" && words[k + 1] === "the")) continue;
      else if (SOUNDS_LIKE[w] && (DEGREE[words[k + 1]] || w === "won")) degrees.push(SOUNDS_LIKE[w]);
      else break;
      to = k;
    }
    if (degrees.length >= minLength && degrees.length > (best?.degrees.length ?? 0)) best = { from, to, degrees };
  }
  return best;
}

/** The progression call in `t` (lower-case words, spaces around) and what is left of the sentence. */
export function findProgression(t: string): { call: ToolCall; rest: string } | null {
  if (STOP.test(t)) return { call: { name: "stop_progression", args: {} }, rest: " " };
  const named = NAMES.find(([re]) => re.test(t));
  if (named) return { call: call({ name: named[1] }), rest: t.replace(named[0], " ").replace(MENTION, " ") };

  const each = t.match(BARS_EACH);
  const bars = each ? (Number(each[1]) || DEGREE[each[1]] || 8) : 1;
  let s = each ? t.replace(each[0], " ") : t;
  const mentioned = MENTION.test(s) || /\bchords\b/.test(s);
  // "1 5 6 4" is often written "1564"; a tempo never comes with these words.
  if (mentioned || /\b(?:play|loop)\b/.test(s)) if (!/\b(?:tempo|bpm)\b/.test(s)) s = s.replace(/\b[1-7]{3,6}\b/g, (d) => d.split("").join(" "));
  const words = s.trim().split(/\s+/);
  const run = degreeRun(words, mentioned ? 2 : 3);
  if (run) {
    const rest = [...words.slice(0, run.from), ...words.slice(run.to + 1)].join(" ");
    return { call: call({ chords: run.degrees.map((degree) => ({ degree, bars })) }), rest: ` ${rest} `.replace(MENTION, " ") };
  }
  if (MENTION.test(s) && !each) return { call: call({}), rest: s.replace(MENTION, " ") };
  return null;
}
