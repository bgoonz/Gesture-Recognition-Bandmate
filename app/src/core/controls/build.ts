// Makes controls that keep their value in one saved setting.
import { DEFAULT_SETTINGS, type Settings } from "../settings";
import type { ChoiceControl, Control, NumberControl, OnOffControl, Option } from "./types";

type KeysOf<T> = { [K in keyof Settings]: Settings[K] extends T ? K : never }[keyof Settings];
type Described<C extends Control, Made extends keyof C = never> = Omit<C, "kind" | "keys" | "get" | "set" | "clean" | Made> & Partial<Pick<C, "get" | "set" | "clean">>;

export function onOff(key: KeysOf<boolean>, rest: Described<OnOffControl>): OnOffControl {
  return {
    kind: "on/off",
    keys: [key],
    get: ({ settings }) => settings[key],
    set: (ctx, value) => ctx.update({ [key]: value }),
    clean: (saved) => ({ [key]: typeof saved[key] === "boolean" ? saved[key] : DEFAULT_SETTINGS[key] }),
    ...rest,
  };
}

const SAME = { shown: (v: number) => v, saved: (v: number) => v };

/** `scale`: for a number that is saved differently from how it is shown. */
export function number(key: KeysOf<number>, rest: Described<NumberControl, "default">, scale = SAME): NumberControl {
  const [low, high] = [scale.saved(rest.min), scale.saved(rest.max)].sort((a, b) => a - b);
  return {
    kind: "number",
    keys: [key],
    default: scale.shown(DEFAULT_SETTINGS[key]),
    get: ({ settings }) => scale.shown(settings[key]),
    set: (ctx, value) => ctx.update({ [key]: scale.saved(value as number) }),
    clean: (saved) => {
      const n = Number(saved[key]);
      return { [key]: Number.isFinite(n) ? Math.max(low, Math.min(high, n)) : DEFAULT_SETTINGS[key] };
    },
    ...rest,
  };
}

interface SavedOption extends Option {
  /** What is saved for it, if not the value itself. */
  saved?: string | number;
  /** What older versions saved for it. */
  once?: string;
}

export function choice(key: KeysOf<string | number>, options: SavedOption[], rest: Described<ChoiceControl, "options">): ChoiceControl {
  const savedAs = (o: SavedOption) => o.saved ?? o.value;
  const optionFor = (saved: unknown) => options.find((o) => savedAs(o) === saved || (o.once !== undefined && o.once === saved));
  return {
    kind: "choice",
    keys: [key],
    options,
    get: ({ settings }) => optionFor(settings[key])?.value ?? String(settings[key]),
    set: (ctx, value) => {
      const o = options.find((x) => x.value === value);
      ctx.update({ [key]: o ? savedAs(o) : value });
    },
    clean: (saved) => {
      const o = optionFor(saved[key]);
      return { [key]: o ? savedAs(o) : DEFAULT_SETTINGS[key] };
    },
    ...rest,
  };
}
