// The controls as the AI sees them.
import type { Settings } from "../settings";
import { CONTROLS } from "./catalogue";
import type { Control, Value } from "./types";
import { valueText } from "./wording";

/** These have a tool of their own. */
const OWN_TOOL = new Set(["tempo", "key", "time_signature", "kazoo_listening"]);

const forAI = CONTROLS.filter((c) => c.voice !== "never" && !OWN_TOOL.has(c.id));
export const AI_SETTINGS = forAI.map((c) => c.id);
/** Named to the AI so it can say where they are. */
export const BY_HAND_ONLY = CONTROLS.filter((c) => c.voice === "never").map((c) => c.label);

function possible(c: Control): string {
  if (c.kind === "on/off") return "true or false";
  if (c.kind === "number") return `a number from ${c.min} to ${c.max}${c.unit && ` (${c.unit.trim()})`}, default ${c.default}`;
  return c.options.map((o) => `"${o.value}"${o.label.toLowerCase() === o.value.toLowerCase() ? "" : ` (${o.label})`}`).join(" or ");
}

/** The quoted names are the ones on screen. */
export const describeSettings = () => forAI.map((c) => `${c.id}: "${c.label}", ${possible(c)}. ${c.help}${c.voice === "train" ? " Only in Train." : ""}`).join("\n");

/** Every setting the AI may read, as shown on screen. */
export const settingValues = (settings: Settings): Record<string, Value> =>
  Object.fromEntries(forAI.map((c) => {
    const v = c.get({ settings });
    return [c.id, c.kind === "choice" ? valueText(c, v) : v];
  }));
