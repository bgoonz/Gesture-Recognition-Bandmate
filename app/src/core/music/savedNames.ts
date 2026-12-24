// Names people give the music they save, and finding it again by what they call it out loud.
import { spokenKey } from "../signs/names";

export const MAX_NAME = 40;

interface Named {
  name: string;
  aliases?: string[];
}

export const findSaved = <T extends Named>(items: readonly T[], spoken: string): T | undefined => {
  const key = spokenKey(spoken);
  if (!key) return undefined;
  return items.find((x) => spokenKey(x.name) === key) ?? items.find((x) => x.aliases?.some((a) => spokenKey(a) === key));
};

/** A new name as it is written down; throws when it is empty or another thing has it. */
export function newName<T extends Named>(items: readonly T[], spoken: string, self?: T): string {
  const clean = spoken.trim().slice(0, MAX_NAME);
  if (!clean) throw new Error("say the name too");
  const taken = findSaved(items, clean);
  if (taken && taken !== self) throw new Error(`there already is one called ${taken.name}`);
  return clean.charAt(0).toUpperCase() + clean.slice(1);
}
