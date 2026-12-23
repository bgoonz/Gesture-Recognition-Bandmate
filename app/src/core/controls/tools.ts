// The controls as the AI sees them, and the tool calls that are really commands to a control.
import type { Settings } from "../settings";
import { CONTROLS } from "./catalogue";
import type { Command, Control, Value } from "./types";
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

const amount = (v: unknown) => (v === undefined ? undefined : Number(v));

/** What a tool call asks of the controls, or null when it is about something else. */
export function toCommands(name: string, a: Record<string, unknown>): Command[] | null {
  switch (name) {
    case "control": return [a as unknown as Command]; // from the local rules, which speak in commands
    case "change_setting": return [{ do: "set", control: String(a.setting), value: a.value }];
    case "set_tempo": return [a.bpm !== undefined ? { do: "set", control: "tempo", value: a.bpm } : { do: "nudge", control: "tempo", by: amount(a.change), times: amount(a.times) }];
    case "set_key": return [{ do: "set", control: "key", value: a.mode === undefined ? a.tonic : `${a.tonic} ${a.mode}` }];
    case "transpose": return [{ do: "nudge", control: "key", by: amount(a.semitones) }];
    case "set_meter": return [{ do: "set", control: "time_signature", value: a.meter }];
    case "chord_signs": return [{ do: "set", control: "chord_signs_during_loop", value: a.do }];
    case "stop_listening": return [{ do: "set", control: "kazoo_listening", value: false }];
    default: return null;
  }
}
