// Taking back a deletion: whatever it removed is put back, and everything done since stays.
import { newId, type Modifier, type Sign, type Variant } from "../signs/types";
import type { Library, Vocabulary } from "./vocabulary";

interface HasId {
  id: string;
}
const byId = <T extends HasId>(list: readonly T[] | undefined, { id }: HasId) => list?.find((x) => x.id === id);

/** `now`, with what is in `before` but not in `after` back in its place. `both` handles what is in all three. */
function merge<T extends HasId>(now: readonly T[], before: readonly T[], after: readonly T[], both: (now: T, before: T, after: T) => T | T[]): T[] {
  const out = now.flatMap((x) => {
    const [was, then] = [byId(before, x), byId(after, x)];
    return was && then && was !== then ? both(x, was, then) : [x];
  });
  before.forEach((x, at) => {
    if (!byId(after, x) && !byId(now, x)) out.splice(at, 0, x);
  });
  return out;
}

const recorded = (v: Variant) => v.samples.length > 0 || !!v.takes?.length;

/** A cleared recording comes back. If that way of making the sign was recorded again since, both are kept. */
function variantBack(now: Variant, before: Variant, after: Variant): Variant[] {
  if (!recorded(before) || recorded(after)) return [now];
  return recorded(now) ? [now, { ...before, id: newId("v") }] : [before];
}

const modifierBack = (now: Modifier, before: Modifier, after: Modifier): Modifier =>
  before.takes.length && !after.takes.length ? { ...now, takes: [...before.takes, ...now.takes], leaving: [...before.leaving, ...now.leaving] } : now;

function signBack(now: Sign, before: Sign, after: Sign): Sign {
  const modifiers = merge(now.modifiers ?? [], before.modifiers ?? [], after.modifiers ?? [], modifierBack);
  // Clearing a built-in sign also gave it back its first name and one blank variant.
  const renamed = before.name !== after.name && now.name === after.name ? { name: before.name, aliases: before.aliases } : {};
  const all = merge(now.variants, before.variants, after.variants, variantBack);
  const variants = all.filter((v) => recorded(v) || byId(before.variants, v) || !byId(after.variants, v));
  return { ...now, ...renamed, variants: variants.length ? variants : all, ...(modifiers.length || now.modifiers ? { modifiers } : {}) };
}

/** Two signs, or two sets, can't share a name: the one that comes back gives way. */
function named<T extends HasId & { name: string }>(list: T[], returned: (x: T) => boolean): T[] {
  const taken = new Set(list.filter((x) => !returned(x)).map((x) => x.name.toLowerCase()));
  return list.map((x) => {
    if (!returned(x)) return x;
    let name = x.name;
    for (let i = 2; taken.has(name.toLowerCase()); i++) name = `${x.name} ${i}`;
    taken.add(name.toLowerCase());
    return name === x.name ? x : { ...x, name };
  });
}

const setBack = (now: Vocabulary, before: Vocabulary, after: Vocabulary): Vocabulary => ({
  ...now,
  signs: named(merge(now.signs, before.signs, after.signs, signBack), (s) => !byId(now.signs, s)),
});

/** The library as it is now, with what went from `before` to `after` put back. */
export const putBack = (now: Library, before: Library, after: Library): Library => ({
  ...now,
  vocabularies: named(merge(now.vocabularies, before.vocabularies, after.vocabularies, setBack), (v) => !byId(now.vocabularies, v)),
});
