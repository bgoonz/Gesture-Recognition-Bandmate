import { cleanSwitches } from "../midi/switches";
import { DEFAULT_SETTINGS, type Settings } from "../settings";
import { CONTROLS } from "./catalogue";

const KEYS = Object.keys(DEFAULT_SETTINGS) as (keyof Settings)[];

/** Fill gaps, pull every value into range and drop settings that are gone (saved data may be old or hand-edited). */
export function sanitizeSettings(raw: Partial<Settings> | null | undefined): Settings {
  const s = { ...DEFAULT_SETTINGS, ...(raw ?? {}) };
  const clean: Settings = Object.assign({}, s, { switches: cleanSwitches(s.switches) }, ...CONTROLS.map((c) => c.clean?.(s)));
  return Object.fromEntries(KEYS.map((k) => [k, clean[k]])) as unknown as Settings;
}
