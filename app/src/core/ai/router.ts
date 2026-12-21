// Common spoken/typed commands handled locally: no network, no cost, no delay.
import type { Sign } from "../signs/types";
import { patternIn } from "./patternWords";
import { findProgression } from "./progressionWords";
import { findSignCommand } from "./signWords";
import type { ToolCall } from "./tools";

const NUM: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, i: 1, ii: 2, iii: 3, iv: 4, v: 5, vi: 6, vii: 7 };

const one = (name: string, args: Record<string, unknown> = {}): ToolCall[] => [{ name, args }];

// Speech recognition writes "6/8", "6 8", "six eight" or "68".
const METER_WORDS: [RegExp, string][] = [
  [/\b(?:in |to )?(?:6 8|68|six eight)(?: time)?\b/, "6/8"],
  [/\b(?:in |to )?(?:3 4|34|three four|waltz)(?: time)?\b/, "3/4"],
  [/\b(?:in |to )?(?:4 4|44|four four|common time)(?: time)?\b/, "4/4"],
];

/** Words that ask for nothing by themselves. */
const FILLER = /\b(?:a|an|the|it|them|those|that|this|me|you|we|i|can|could|please|now|okay|ok|so|just|some|play|put|make|give|bring|go|do|switch|change|add|start|loop|set|let|s|in|to|with|and|on|over|under|top|of|chords?|makes|sense|everything|music)\b/g;
const onlyFiller = (t: string) => !t.replace(FILLER, " ").trim();

/** The tool calls for a command, or null when it needs the AI. `signs` are the ones it may talk about. */
export function localRoute(raw: string, signs: readonly Sign[] = []): ToolCall[] | null {
  const t = ` ${raw.toLowerCase().replace(/[^a-z0-9#\s]/g, " ").replace(/\s+/g, " ").trim()} `;
  const sign = findSignCommand(t, signs);
  if (sign) return [sign];
  // Before time signatures: "one three four" is three chords, not 3/4.
  const progression = findProgression(t);
  if (!progression) return routeMeter(t);
  if (onlyFiller(progression.rest)) return [progression.call];
  const rest = routeMeter(progression.rest); // "congas in 6/8 with a one four five"
  return rest ? [...rest, progression.call] : null;
}

function routeMeter(t: string): ToolCall[] | null {
  const meter = METER_WORDS.find(([re]) => re.test(t));
  if (meter) {
    t = t.replace(meter[0], " ").replace(/\s+/g, " ");
    const meterCall = one("set_meter", { meter: meter[1] });
    if (onlyFiller(t)) return meterCall;
    const rest = routeWords(t) ?? routeWords(` play${t}`); // "congas in 6/8" means play them
    return rest ? [...meterCall, ...rest] : null; // something else in there: let the AI do all of it
  }
  return routeWords(t);
}

function routeWords(t: string): ToolCall[] | null {
  const pat = patternIn(t);
  if (pat) {
    if (/\b(stop|drop|kill|cut|lose|no more|without)\b/.test(t)) return one("rhythm", { pattern: pat, on: false });
    if (/\b(start|play|bring in|add|give me|go|on)\b/.test(t) && pat !== "all") return one("rhythm", { pattern: pat, on: true });
  }
  if (/^ (stop|stop all|stop everything|panic|kill it|kill everything|everybody stop) $/.test(t)) return one("stop_all");
  if (/^ (undo|undo that|undo it|go back|take that back|put it back|revert|revert that|never mind|nevermind) $/.test(t)) return one("undo");
  const chord = t.match(/\b(?:chord|to the|go to|play the)\s+(one|two|three|four|five|six|seven|[1-7]|i{1,3}|iv|vi{0,2}|v)\b/);
  if (chord) return one("set_chord", { degree: NUM[chord[1]] ?? Number(chord[1]) });
  if (/\bchord off\b|\bstop the chord\b/.test(t)) return one("chord_off");
  const drone = t.match(/\bdrone (on|off)\b/) ?? t.match(/\b(start|stop) the drone\b/);
  if (drone) return one("drone", { on: drone[1] === "on" || drone[1] === "start" });
  const nudge: [RegExp, string, number][] = [
    // whole phrase, or the word inside a short sentence ("a bit louder please")
    [/\b(louder|bigger|build it up|more intensity)\b|^ build $/, "Intensity", 25],
    [/\b(quieter|softer|bring it down|less intensity)\b/, "Intensity", -25],
    [/\b(brighter)\b/, "Brightness", 25],
    [/\b(darker)\b/, "Brightness", -25],
    [/\b(more reverb|more space)\b/, "Space", 25],
    [/\b(less reverb|less space|drier)\b/, "Space", -25],
  ];
  for (const [re, knob, change] of nudge) if (re.test(t)) return one("set_knob", { knob, change });
  const tempo = t.match(/\b(?:tempo|bpm)\s+(\d{2,3})\b/) ?? t.match(/\b(\d{2,3}) bpm\b/);
  if (tempo) return one("set_tempo", { bpm: Number(tempo[1]) });
  const scene = t.match(/\bscene (\d|one|two|three|four|five|six|seven|eight)\b/);
  if (scene) return one("launch_scene", { scene: NUM[scene[1]] ?? Number(scene[1]) });
  return null;
}
