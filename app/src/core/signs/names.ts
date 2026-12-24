// Finding a sign by what someone calls it out loud, and renaming it.
import { REST_ID, type Sign } from "./types";

const NUMBER: Record<string, string> = { one: "1", won: "1", two: "2", to: "2", too: "2", three: "3", four: "4", for: "4", five: "5", six: "6", seven: "7", eight: "8", ate: "8", nine: "9", ten: "10" };

/** "the Sign One" and "sign 1" are the same name. */
export function spokenKey(name: string): string {
  const words = name.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim().split(" ");
  if (words.length > 1 && ["the", "my"].includes(words[0])) words.shift();
  return words.map((w, i) => (i > 0 || words.length === 1 ? (NUMBER[w] ?? w) : w)).join(" ");
}

/** The sign called `spoken`: its name first, then a name it used to have, then "one" for "Sign 1". */
export function findSign(signs: readonly Sign[], spoken: string): Sign | undefined {
  const k = spokenKey(spoken);
  if (!k) return undefined;
  const mine = signs.filter((s) => s.id !== REST_ID);
  const called = (name: string) => mine.find((s) => spokenKey(s.name) === name) ?? mine.find((s) => s.aliases?.some((a) => spokenKey(a) === name));
  return called(k) ?? (/^\d+$/.test(k) ? called(`sign ${k}`) : called(k.replace(/ sign$/, "")));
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
