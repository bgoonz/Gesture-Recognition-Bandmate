import { cleanSwitches } from "../midi/switches";
import { DEFAULT_SETTINGS, type Settings } from "../settings";
import { CONTROLS } from "./catalogue";

/** Fill gaps and pull every value into range (saved data may be old or hand-edited). */
export function sanitizeSettings(raw: Partial<Settings> | null | undefined): Settings {
  const s = { ...DEFAULT_SETTINGS, ...(raw ?? {}) };
  return Object.assign({}, s, { switches: cleanSwitches(s.switches) }, ...CONTROLS.map((c) => c.clean?.(s)));
}
