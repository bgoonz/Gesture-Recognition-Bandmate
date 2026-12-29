// Wordings that the AI understood and the player chose to keep: from then on they are local rules,
// so they are instant, free, work without internet, and mean the same every time.
import type { Call } from "../controls/calls";
import { digits, tidy, unwrap } from "../controls/words";
import { mend } from "./repair";

export interface Phrase {
  /** The words that count; see phraseKey. */
  key: string;
  /** As it was said. */
  text: string;
  calls: Call[];
  /** What it does. */
  reply: string;
}

/** The same for "Can you thicken it up, please?" and "thicken it up". */
export const phraseKey = (text: string) => unwrap(mend(tidy(text))).request;

/** Music that is written anew, actions about one thing (a sign, a name), and ones that only tell or take back. */
const NOT_ALWAYS_THE_SAME = new Set([
  "play_part", "keep_part", "save_section", "rename_saved", "rename_sign", "assign_sign", "add_modifier", "change_modifier", "remove_modifier", "sign_modifiers",
  "fix_signs", "undo_sign_fix", "undo", "status", "help", "clear_log",
]);
/** These point at something from before, or that is there only now. */
const POINTS_BACK = /\b(?:that|this|these|those|them|again|same|last|latest|previous|before|earlier|other|others|another|next|back|else|instead|too|also)\b/;
/** "A bit faster" is a step, not the tempo it happened to lead to. */
const STEP = /\b(?:more|less|bit|little|up|down|\w{3,}er|double|half|twice)\b/;

/** The amounts and keys in a call that don't move with what they are now. */
const absolutes = ({ args }: Call) => [args.bpm, args.percent, args.value].filter((v): v is number => typeof v === "number");

/** Whether these words can stand for these calls from now on, whatever is playing. */
export function canLearn(text: string, calls: readonly Call[]): boolean {
  const key = phraseKey(text);
  if (!calls.length || key.split(" ").length < 2 || POINTS_BACK.test(key)) return false;
  const words = digits(key).split(" ");
  return calls.every((c) => {
    if (NOT_ALWAYS_THE_SAME.has(c.name)) return false;
    if (STEP.test(key) && absolutes(c).some((n) => !words.includes(String(n)))) return false;
    // "The relative minor" is another key each time.
    return c.name !== "set_key" || words.includes(String(c.args.tonic).toLowerCase().replace(/[^a-g].*$/, ""));
  });
}

/** At most this many wait to be looked at. */
const MOST_OFFERS = 5;
const MOST_DECLINED = 200;

/** What was learned, what is on offer, and what was turned down. Never changed in place. */
export interface Lessons {
  phrases: readonly Phrase[];
  /** Newest first. */
  offers: readonly Phrase[];
  declined: readonly string[];
}
export const NO_LESSONS: Lessons = { phrases: [], offers: [], declined: [] };

/** What the calls do each time: "Intensity up", where the reply only said how far up it was that time. */
function describe(calls: readonly Call[], reply: string): string {
  const steps = calls.map(({ name, args }) => {
    const by = Number(args.change);
    const what = name === "set_tempo" ? "Tempo" : String(args.knob ?? args.layer);
    return by && ["set_knob", "layer_level", "set_tempo"].includes(name) ? `${what[0].toUpperCase()}${what.slice(1)} ${by > 0 ? "up" : "down"}` : null;
  });
  return steps.every(Boolean) ? steps.join("; ") : reply;
}

const without = (list: readonly Phrase[], key: string) => list.filter((p) => p.key !== key);

/** The AI understood `text`, and all of it was done. */
export function offer(l: Lessons, text: string, calls: readonly Call[], reply: string): Lessons {
  const key = phraseKey(text);
  if (!canLearn(text, calls) || l.declined.includes(key) || l.phrases.some((p) => p.key === key)) return l;
  return { ...l, offers: [{ key, text, calls: [...calls], reply: describe(calls, reply) }, ...without(l.offers, key)].slice(0, MOST_OFFERS) };
}

export function accept(l: Lessons, key: string): Lessons {
  const phrase = l.offers.find((p) => p.key === key);
  return phrase ? { ...l, phrases: [...without(l.phrases, key), phrase], offers: without(l.offers, key) } : l;
}

export const decline = (l: Lessons, key: string): Lessons => ({ ...l, offers: without(l.offers, key), declined: [...l.declined.filter((k) => k !== key), key].slice(-MOST_DECLINED) });

/** It was undone, so it wasn't what was meant; it may be right another time. */
export const withdraw = (l: Lessons, key: string): Lessons => ({ ...l, offers: without(l.offers, key) });

export const forget = (l: Lessons, key: string): Lessons => ({ ...l, phrases: without(l.phrases, key) });

export const recall = (l: Lessons, text: string): Call[] | null => {
  const key = phraseKey(text);
  return l.phrases.find((p) => p.key === key)?.calls ?? null;
};
