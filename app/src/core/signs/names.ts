// Finding a sign by what someone calls it out loud, and renaming it.
import { PATTERN_LABELS, type Intent } from "../intents/intents";
import { REST_ID, type Sign } from "./types";

const NUMBER: Record<string, string> = { one: "1", won: "1", two: "2", to: "2", too: "2", three: "3", four: "4", for: "4", five: "5", six: "6", seven: "7", eight: "8", ate: "8", nine: "9", ten: "10" };

/** "the Sign One" and "sign 1" are the same name. */
export function spokenKey(name: string): string {
  const words = name.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim().split(" ");
  if (words.length > 1 && ["the", "my"].includes(words[0])) words.shift();
  return words.map((w, i) => (i > 0 || words.length === 1 ? (NUMBER[w] ?? w) : w)).join(" ");
}

/** Every sign called `spoken`: by its name first, then by a name it used to have, then "one" for "Sign 1". */
function named(signs: readonly Sign[], spoken: string): Sign[] {
  const k = spokenKey(spoken);
  if (!k) return [];
  const mine = signs.filter((s) => s.id !== REST_ID);
  const called = (name: string) => {
    const now = mine.filter((s) => spokenKey(s.name) === name);
    return now.length ? now : mine.filter((s) => s.aliases?.some((a) => spokenKey(a) === name));
  };
  const found = called(k);
  return found.length ? found : called(/^\d+$/.test(k) ? `sign ${k}` : k.replace(/ sign$/, ""));
}

/** The sign called `spoken`: its name first, then a name it used to have, then "one" for "Sign 1". */
export const findSign = (signs: readonly Sign[], spoken: string): Sign | undefined => named(signs, spoken)[0];

/** What a sign is also known by: what it does. */
function doing(intent: Intent): string[] {
  switch (intent.type) {
    case "SET_CHORD": return [`${intent.degree + 1} chord`, `chord ${intent.degree + 1}`];
    case "RHYTHM_TOGGLE": return [PATTERN_LABELS[intent.pattern].toLowerCase(), intent.pattern.toLowerCase()];
    case "PART_TOGGLE": return [intent.part.name.toLowerCase()];
    case "DRONE_TOGGLE": return ["drone"];
    case "LAYER_TOGGLE": return [`mute ${intent.layer}`];
    case "PLAY_SECTION": return [intent.name.toLowerCase()];
    case "SET_SCENE": return [`scene ${intent.scene}`];
    default: return [];
  }
}

/** Every sign `spoken` could mean: by name, or else by what it does ("the four chord"). */
export function signsCalled(signs: readonly Sign[], spoken: string): Sign[] {
  const found = named(signs, spoken);
  if (found.length) return found;
  const what = spoken.toLowerCase().replace(/^(?:the|my) /, "").replace(/ sign$/, "").split(" ").map((w) => NUMBER[w] ?? w).join(" ");
  return signs.filter((s) => s.id !== REST_ID && doing(s.intent).includes(what));
}

/** Rename a sign; its earlier names keep working. Throws if another sign has that name. */
export function renameSign(signs: readonly Sign[], id: string, name: string): Sign[] {
  const clean = name.trim().slice(0, 40);
  if (!clean) throw new Error("say the new name too");
  const same = (n: string) => spokenKey(n) || n; // a name of only symbols has no spoken form
  const taken = signs.find((s) => s.id !== id && same(s.name) === same(clean));
  if (taken) throw new Error(`another sign is already called ${taken.name}`);
  return signs.map((s) => {
    if (s.id !== id) return s;
    const aliases = [...new Set([...(s.aliases ?? []), s.name])].filter((a) => same(a) !== same(clean));
    return { ...s, name: clean, aliases };
  });
}
