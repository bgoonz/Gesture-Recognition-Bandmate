// Brings this computer and the account to the same state. What is here always comes first: it is saved
// here before anything is sent, and nothing made here is ever lost to what comes in.
import { decide, type Agreed, type Step } from "./decide";
import { applyChanges, isSetKey, isUnused, mergeSetup, SETUP, toItems, type Saved, type Setup } from "./saved";

/** Why the account said no. The codes are the server's (server/src), or "offline". */
export class AccountError extends Error {
  constructor(readonly code: string) {
    super(code);
  }
}

export interface AccountStore {
  list(): Promise<{ key: string; version: string }[]>;
  read(key: string): Promise<{ version: string; value: unknown }>;
  /** `seen`: the version last seen there, null for a new item. Returns the new version. */
  write(key: string, value: unknown, seen: string | null): Promise<string>;
  remove(key: string, seen: string): Promise<void>;
}

/** What to remember between visits, for one person. */
export interface Memory {
  user: string;
  agreed: Record<string, Agreed & { setup?: Setup }>;
  deleted: string[];
}
export const newMemory = (user: string): Memory => ({ user, agreed: {}, deleted: [] });

export interface ThisComputer {
  /** What is saved here. The same objects as long as nothing changed. */
  saved(): Saved;
  /** False while someone is playing or recording: then nothing changes, and nothing is sent. */
  free(): boolean;
  /** Make sure what is here is on disk. */
  store(): Promise<void>;
  /** Takes effect at once; resolves when it is on disk. */
  replace(saved: Saved): Promise<void>;
  remember(memory: Memory): Promise<void>;
}

export interface Outcome {
  /** False: it stopped because the player is busy, and has to be done again later. */
  finished: boolean;
  /** Names of things changed in two places, now kept twice. */
  keptBoth: string[];
  /** Names of what the account has no room for. */
  tooBig: string[];
}

const MAX_ROUNDS = 6;
const same = (a: Saved, b: Saved) => a.library === b.library && a.sections === b.sections && a.parts === b.parts && a.settings === b.settings;
const nameOf = (value: object | undefined) => (value && "name" in value ? String(value.name) : "settings");

const prints = new WeakMap<object, string>();
/** A fingerprint of an item (cyrb53 over its JSON). Remembered per object, as sign sets are large. */
export function printOf(value: object): string {
  const known = prints.get(value);
  if (known) return known;
  const text = JSON.stringify(value);
  let a = 0xdeadbeef;
  let b = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    a = Math.imul(a ^ c, 2654435761);
    b = Math.imul(b ^ c, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  const print = `${text.length}-${(4294967296 * (2097151 & b) + (a >>> 0)).toString(36)}`;
  prints.set(value, print);
  return print;
}

export async function sync(account: AccountStore, here: ThisComputer, memory: Memory): Promise<Outcome> {
  const outcome: Outcome = { finished: false, keptBoth: [], tooBig: [] };
  const { agreed } = memory;

  for (let round = 0; round < MAX_ROUNDS; round++) {
    if (!here.free()) return outcome;
    await here.store();
    const saved = here.saved();
    const items = toItems(saved);
    const there = new Map((await account.list()).map((i) => [i.key, i.version]));
    memory.deleted = memory.deleted.filter((key) => !items.has(key)); // it came back

    const steps = new Map<string, Step>();
    for (const key of new Set([...items.keys(), ...there.keys(), ...Object.keys(agreed)])) {
      const item = items.get(key);
      steps.set(key, decide({ here: item && printOf(item), agreed: agreed[key], there: there.get(key), deleted: memory.deleted.includes(key) }));
    }
    const all = (...which: Step[]) => [...steps].flatMap(([key, step]) => (which.includes(step) ? [key] : []));

    // The empty set a new browser starts with makes way for the account's.
    const firstTime = !Object.keys(agreed).some(isSetKey) && [...there.keys()].some(isSetKey);
    const unused = firstTime ? saved.library.vocabularies.filter(isUnused).map((v) => `set:${v.id}`).filter((key) => steps.get(key) === "send") : [];

    const incoming = all("get", "both");
    if (incoming.length || unused.length || all("remove here").length) {
      const got = new Map(await Promise.all(incoming.map(async (key) => [key, await account.read(key)] as const)));
      if (!here.free()) return outcome;
      if (!same(here.saved(), saved)) continue; // changed meanwhile: look again

      const put = new Map<string, unknown>([...got].map(([key, { value }]) => [key, value]));
      const keepBoth = new Set(all("both").filter((key) => key !== SETUP && printOf(put.get(key) as object) !== printOf(items.get(key)!)));
      const change = { put, keepBoth, remove: new Set([...unused, ...all("remove here")]) };
      const theirs = applyChanges(saved, change);
      // Settings merge one by one instead.
      const setup = put.get(SETUP) as Setup | undefined;
      const next = setup && steps.get(SETUP) === "both" ? applyChanges(saved, { ...change, put: new Map([...put, [SETUP, mergeSetup(agreed[SETUP]?.setup, items.get(SETUP) as Setup, setup)]]) }) : theirs;
      await here.replace(next);

      const now = toItems(theirs);
      for (const [key, { version }] of got) {
        const item = now.get(key)!;
        agreed[key] = { version, print: printOf(item), ...(key === SETUP && { setup: item as Setup }) };
      }
      for (const key of all("remove here")) delete agreed[key];
      memory.deleted = memory.deleted.filter((key) => !got.has(key));
      outcome.keptBoth.push(...[...keepBoth].map((key) => nameOf(items.get(key))));
      await here.remember(memory);
      continue;
    }

    for (const key of all("forget")) delete agreed[key];
    memory.deleted = memory.deleted.filter((key) => steps.get(key) !== "forget");
    outcome.tooBig = [];
    let again = false;
    for (const key of all("send", "remove there")) {
      if (!here.free()) return outcome;
      const item = items.get(key);
      try {
        if (item) agreed[key] = { version: await account.write(key, item, there.get(key) ?? null), print: printOf(item), ...(key === SETUP && { setup: item as Setup }) };
        else {
          await account.remove(key, there.get(key)!);
          delete agreed[key];
          memory.deleted = memory.deleted.filter((k) => k !== key);
        }
      } catch (e) {
        const code = e instanceof AccountError ? e.code : "";
        if (code === "changed" || code === "missing") again = true; // another computer was first
        else if (code === "too-big" || code === "full") outcome.tooBig.push(nameOf(item));
        else throw e;
      }
      await here.remember(memory);
    }
    await here.remember(memory);
    if (!again && same(here.saved(), saved)) return { ...outcome, finished: true };
  }
  return outcome;
}
