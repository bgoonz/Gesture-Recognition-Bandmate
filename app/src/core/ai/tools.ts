// Kazoo's preset functions. The AI can only act through these, so it only follows commands.
import { KNOBS, PATTERN_IDS } from "../intents/intents";
import { METERS } from "../music/meter";
import { TONICS } from "../music/theory";

export const AI_MODELS: [id: string, label: string][] = [
  ["anthropic/claude-haiku-5.5", "Claude Haiku 5.5 (fast, cheapest)"],
  ["anthropic/claude-sonnet-5.5", "Claude Sonnet 5.5 (smarter, ~20× the cost)"],
];

export const SETTING_NAMES = {
  hold_ms: "How long a sign must be held before it counts, 0 to 1500 ms (default 200)",
  strictness: "Recognition strictness 0.6 to 2 (higher = fewer wrong triggers, more missed signs; default 1)",
  motion_limit: "Ignore hands moving faster than this many palm lengths per second, 0.5 to 20 (default 3)",
  height_knob: "What raising/lowering a held chord sign controls: Intensity, Brightness, Space, Movement or nothing",
  tilt_knob: "What tilting a held chord sign controls: Intensity, Brightness, Space, Movement or nothing",
  knob_sensitivity: "How far the knobs move per hand movement, 0.5 to 2 (default 1)",
  chord_changes_land: "When chord changes happen: 'right away', 'next beat' or 'next bar'",
  seventh_chords: "true/false: play 7th chords",
  metronome: "true/false: metronome click",
  mute_browser_sound: "true/false: mute the in-browser synth (when the DAW makes the sound)",
} as const;
export type SettingName = keyof typeof SETTING_NAMES;

export interface ToolDef {
  type: "function";
  function: { name: string; description: string; parameters: object };
}

const fn = (name: string, description: string, properties: object = {}, required: string[] = []): ToolDef => ({
  type: "function",
  function: { name, description, parameters: { type: "object", properties, required, additionalProperties: false } },
});

export const TOOLS: ToolDef[] = [
  fn("set_chord", "Play a chord of the current key, by scale degree (1 = I ... 7 = VII).", { degree: { type: "integer", minimum: 1, maximum: 7 } }, ["degree"]),
  fn("chord_off", "Stop the held chord (pad, keys, bass)."),
  fn("drone", "Turn the drone (root + fifth of the key) on or off.", { on: { type: "boolean" } }, ["on"]),
  fn("rhythm", "Start or stop a rhythm pattern: shaker, congas, bassGroove (bass line following the chord), arp (arpeggio of the chord), or all (only for stopping).",
    { pattern: { type: "string", enum: [...PATTERN_IDS, "all"] }, on: { type: "boolean" } }, ["pattern", "on"]),
  fn("set_knob", "Set or nudge a sound knob (macro). Give value 0-127 to set it, or change -127..127 to nudge it.",
    { knob: { type: "string", enum: KNOBS }, value: { type: "integer", minimum: 0, maximum: 127 }, change: { type: "integer", minimum: -127, maximum: 127 } }, ["knob"]),
  fn("launch_scene", "Launch song section (scene) 1 to 8 in the DAW. Only does something when a DAW is connected over MIDI.", { scene: { type: "integer", minimum: 1, maximum: 8 } }, ["scene"]),
  fn("set_key", "Change the key.", { tonic: { type: "string", enum: TONICS }, mode: { type: "string", enum: ["major", "minor"] } }, ["tonic", "mode"]),
  fn("set_meter", "Change the time signature of the rhythm patterns and bar lines (takes effect on the next bar).", { meter: { type: "string", enum: METERS } }, ["meter"]),
  fn("set_tempo", "Set the app's own tempo in BPM (when the DAW sends its clock, the DAW's tempo wins).", { bpm: { type: "integer", minimum: 40, maximum: 220 } }, ["bpm"]),
  fn("stop_all", "Panic: stop every sound immediately."),
  fn("undo", "Undo Kazoo's last change: put the chord, drone, rhythms, knobs and settings back the way they were before it."),
  fn("change_setting", `Change an app setting. Settings: ${Object.entries(SETTING_NAMES).map(([k, v]) => `${k}: ${v}`).join("; ")}.`,
    { setting: { type: "string", enum: Object.keys(SETTING_NAMES) }, value: { type: "string", description: "the new value, as text (numbers and true/false too)" } }, ["setting", "value"]),
];

export const SYSTEM_PROMPT = `You are Kazoo, the AI bandmate inside a gesture-controlled music app for a live drummer.
You only follow commands. Never choose music on your own, never add parts nobody asked for.
Act by calling the tools; you may call several. Then reply in ONE short sentence (under 15 words) saying what you did.
If a request can't be done with the tools, say so in one sentence and name the closest thing you can do.
Things you cannot do: teach or record hand signs (that's the Train tab), write new melodies or sounds, change the DAW's own tempo, or anything outside this app.
"Louder/bigger/build" = nudge Intensity up about 25; "quieter/softer/bring it down" = down. "Darker/brighter" = Brightness. "More/less reverb/space" = Space.
Degree words: one=1, two=2, ..., "the four chord"=4, "the five"=5. Roman numerals map the same way.`;

export interface ToolCall {
  name: string;
  args: Record<string, unknown>;
}
