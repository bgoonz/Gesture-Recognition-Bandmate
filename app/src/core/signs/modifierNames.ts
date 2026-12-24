// Modifiers in words: which change someone means, and what a sign's modifiers can be. The choices
// come from changesFor, the same list as the menu in Train.
import { digits, tidy } from "../controls/words";
import { barCount, INTENT_CHOICES } from "../intents/intents";
import { changesFor, describeChange, modifiersFor, sameChange, type Change } from "./modifiers";
import type { Modifier, Sign } from "./types";

/** "that makes it", "to a", "should be": words before the change that don't say which. */
const BEFORE = /^(?:that|which|so|to|it|its|is|should|be|now|do|does|just make|makes?|making|turns?|into|plays?|means?|will|can|and|for|with|as|a|an|the|of|instead|chord|sound|them|by|say) /;
const CHORD_WORDS: Record<string, string> = {
  miner: "minor", mine: "minor", mayor: "major", aug: "augmented", augment: "augmented", diminish: "diminished", dim: "diminished", seven: "seventh", sevenths: "seventh", "7": "seventh", "7th": "seventh", flip: "swap", flips: "swap", switch: "swap", swaps: "swap",
};
const ROMAN: Record<string, string> = { i: "1", ii: "2", iii: "3", iv: "4", v: "5", vi: "6", vii: "7" };

/** "That makes it minor" is "minor". */
export function changeWords(t: string): string {
  let s = `${t} `;
  while (BEFORE.test(s)) s = s.replace(BEFORE, "");
  return s.trim();
}

/** One spelling for what a change is called on screen and for the ways to say it. */
const plain = (words: string): string =>
  changeWords(digits(tidy(words)))
    .replace(/\b(?:instead|please|too|the|a|this)\b/g, " ").replace(/\b([a-g]) sharp\b/g, "$1#").replace(/ +/g, " ").trim()
    .replace(/^(?:it )?(?:comes?|coming|goes|brings?|bring) (?:(?:it|everything|band|music|all) )*back\b/, "back")
    .replace(/^back(?: in)?(?: again)?(?: (?:after|in|for))? (\d+) bars?(?: later)?$/, "back in after $1 bar")
    .replace(/^(?:only |just )stops? (.+)$/, "stop only $1").replace(/^stops? (.+) only$/, "stop only $1").replace(/^stops\b/, "stop").replace(/^mutes\b/, "mute").replace(/\bjust\b/g, "only")
    .replace(/ (?:one|1) only$/, " only 1")
    .replace(/^(\S+) chord$/, "$1")
    .split(" ").map((w) => CHORD_WORDS[w] ?? w).join(" ")
    .replace(/^swap (?:between )?(?:major (?:and |or |to )?minor|minor (?:and |or |to )?major)$/, "swap major minor")
    .replace(/^loop .+/, (l) => l.replace(/\b[iv]+\b/g, (r) => ROMAN[r] ?? r))
    .replace(/^(\d(?: \d)+)(?: loop)?$/, "loop $1");

const labelOf = (c: Change) => plain(describeChange(c));

/** The ones that `words` could mean: the one with exactly that name, or all that have the words in their name. */
export function changesCalled(changes: readonly Change[], words: string): Change[] {
  const said = plain(words);
  if (!said) return [];
  const exact = changes.filter((c) => labelOf(c) === said);
  return exact.length ? exact : changes.filter((c) => ` ${labelOf(c)} `.includes(` ${said} `));
}

let every: Change[] | null = null;
/** Whether some sign could have a modifier called this: "the *minor* modifier". */
export function isChange(words: string): boolean {
  every ??= INTENT_CHOICES.flatMap((c) => changesFor(c.intent)).filter((c, i, all) => all.findIndex((x) => sameChange(x, c)) === i);
  return changesCalled(every, words).length > 0;
}

const MOST = 6;
/** "minor, major or seventh", short enough for the video. */
export function listChanges(changes: readonly Change[]): string {
  const bars = changes.flatMap((c) => (c.type === "BACK_IN" ? [c.bars] : []));
  const or = (items: readonly (string | number)[]) => (items.length > 1 ? `${items.slice(0, -1).join(", ")} or ${items[items.length - 1]}` : String(items[0] ?? ""));
  const names = [...(bars.length ? [bars.length > 1 ? `back in after ${or(bars)} bars` : `back in after ${barCount(bars[0])}`] : []), ...changes.filter((c) => c.type !== "BACK_IN").map(describeChange)];
  return names.length > MOST ? `${names.slice(0, MOST).join(", ")} or another` : or(names);
}

/** What to say to give the sign this modifier. */
export function sayToAdd(sign: Sign, change: Change): string {
  if (change.type === "CHORD") return `add a ${describeChange(change)} modifier to ${sign.name}`;
  if (change.type === "BACK_IN") return `add a modifier to ${sign.name} that comes ${describeChange(change)}`;
  return `add a modifier to ${sign.name}: ${describeChange(change)}`;
}

/** The changes that no modifier on this sign makes yet, the plainest first. */
export function unusedChanges(signs: readonly Sign[], sign: Sign): Change[] {
  const used = modifiersFor(signs, sign);
  const free = changesFor(sign.intent).filter((c) => !used.some((m) => sameChange(m.change, c)));
  const swap = (c: Change) => c.type === "CHORD" && c.to === "swap";
  return [...free.filter((c) => !swap(c)), ...free.filter(swap)];
}

/** "minor (not recorded yet)". */
export const describeModifier = (m: Modifier) => `${describeChange(m.change)}${m.takes.length ? "" : " (not recorded yet)"}`;
