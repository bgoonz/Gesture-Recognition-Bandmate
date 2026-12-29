// Common spoken/typed commands handled locally: no network, no cost, no delay.
// A sentence is split into commands ("congas and a one four five, then louder"); if any part
// isn't understood, the whole sentence goes to the AI, so nothing is silently dropped.
import { clause, onlyNamed } from "../controls/phrases";
import type { Command } from "../controls/types";
import { tidy, unwrap } from "../controls/words";
import { TONICS } from "../music/theory";
import { kindIn } from "../rhythm/part";
import type { Sign } from "../signs/types";
import { findAppAction } from "./actionWords";
import { findDrums } from "./drumWords";
import { findModifierRequest } from "./modifierWords";
import { patternIn, patternsIn } from "./patternWords";
import { DEGREE, findProgression } from "./progressionWords";
import { mend, repair } from "./repair";
import { findSignCommand } from "./signWords";
import type { ToolCall } from "./tools";

const NUMBER: Record<string, number> = { a: 1, ...DEGREE, eight: 8, ten: 10, twelve: 12, sixteen: 16 };
const number = (w: string) => NUMBER[w] ?? Number(w);

const one = (name: string, args: Record<string, unknown> = {}): ToolCall[] => [{ name, args }];

/** Changes to controls, as tool calls. */
export const controlCalls = (commands: readonly Command[]): ToolCall[] => commands.map((c) => ({ name: "control", args: { ...c } }));

// Speech recognition writes "6/8", "6 8", "six eight" or "68".
const METER_WORDS: [RegExp, string][] = [
  [/\b(?:in |to )?(?:6 8|68|six (?:eight|eighths?))(?: time)?\b/, "6/8"],
  [/\b(?:in |to )?(?:5 8|58|five (?:eight|eighths?))(?: time)?\b/, "5/8"],
  [/\b(?:in |to )?(?:7 8|78|seven (?:eight|eighths?))(?: time)?\b/, "7/8"],
  [/\b(?:in |to )?(?:12 8|128|twelve (?:eight|eighths?))(?: time)?\b/, "12/8"],
  [/\b(?:in |to )?(?:5 4|54|five four|five quarters?)(?: time)?\b/, "5/4"],
  [/\b(?:in |to )?(?:3 4|34|three four|waltz)(?: time)?\b/, "3/4"],
  [/\b(?:in |to )?(?:4 4|44|four four|common time)(?: time)?\b/, "4/4"],
];

/** Words that ask for nothing by themselves. */
const FILLER = /\b(?:a|an|the|it|them|those|that|this|me|you|we|i|can|could|please|now|okay|ok|so|just|some|play|put|make|give|bring|go|do|switch|change|add|start|loop|set|let|s|in|to|with|try|use|and|on|over|under|top|of|chords?|time signature|makes|sense|everything|music)\b/g;
const onlyFiller = (t: string) => !t.replace(FILLER, " ").trim();
const JOINS = /\b(?:and then|and also|then|also|and)\b/;

/** The tool calls for a command, or null when it needs the AI. `signs` are the ones it may talk about. */
export function localRoute(raw: string, signs: readonly Sign[] = []): ToolCall[] | null {
  const t = ` ${mend(raw.toLowerCase().replace(/[^a-z0-9#\s]/g, " ").replace(/\s+/g, " ").trim())} `;
  return routeSentence(t, signs) ?? routeSentence(repair(t), signs);
}

function routeSentence(t: string, signs: readonly Sign[]): ToolCall[] | null {
  const whole = findModifierRequest(unwrap(tidy(t)).request, signs)?.call ?? findSignCommand(t, signs);
  if (whole) return [whole];
  // Before time signatures: "one three four" is three chords, not 3/4.
  const progression = findProgression(t);
  if (!progression) return routeParts(t, signs);
  if (onlyFiller(progression.rest)) return [progression.call];
  const rest = routeParts(progression.rest, signs); // "congas in 6/8 with a one four five"
  return rest ? [...rest, progression.call] : null;
}

/** A request about the drums, with or without a time signature: "a beat in 7/8 with kick and snare". */
function routeDrums(t: string): ToolCall[] | null {
  const meter = METER_WORDS.find(([re]) => re.test(t));
  const drums = findDrums(meter ? t.replace(meter[0], " ").replace(/\s+/g, " ") : t, onlyFiller);
  return drums && [...(meter ? one("set_meter", { meter: meter[1] }) : []), drums];
}

function routeParts(t: string, signs: readonly Sign[]): ToolCall[] | null {
  const drums = routeDrums(t); // before splitting: "kick, snare and hats" is one request
  if (drums) return drums;
  const parts = t.split(JOINS).map((p) => ` ${p.trim()} `).filter((p) => p.trim());
  if (parts.length < 2) return routeMeter(t, signs);
  const calls: ToolCall[] = [];
  let verb = "play";
  let off = false;
  for (const p of parts) {
    if (/\b(?:stop|drop|kill|cut|lose|mute|off)\b/.test(p)) verb = "stop";
    else if (/\b(?:start|play|bring|add)\b/.test(p)) verb = "play";
    // "bring in the congas and the shaker", "stop the congas and the metronome": the second part borrows the verb
    if (!onlyNamed(p.trim())) off = /\b(?:off|stop|drop|kill|cut|lose|mute)\b/.test(p);
    const c = routeDrums(p) ?? routeMeter(off && onlyNamed(p.trim()) ? ` turn off${p}` : p, signs) ?? (patternIn(p) ? routeWords(` ${verb}${p}`) : null);
    if (c) calls.push(...c);
    else if (!onlyFiller(p)) return null;
  }
  // "Drop out for eight and then come back": it comes back by itself.
  const back = calls.findIndex((c, i) => c.name === "come_back" && calls[i - 1]?.name === "drop_out" && calls[i - 1].args.bars);
  if (back > 0) calls.splice(back, 1);
  return calls.length ? calls : null;
}

function routeMeter(t: string, signs: readonly Sign[]): ToolCall[] | null {
  const { request } = unwrap(tidy(t));
  const modifier = findModifierRequest(request, signs);
  if (modifier?.unclear) return null; // don't do only the other parts
  const own = findAppAction(request) ?? modifier?.call ?? findSignCommand(request, signs);
  if (own) return [own];
  const said = clause(request); // before time signatures: "tempo 128" is not 12/8
  if (said) return "commands" in said ? controlCalls(said.commands) : null;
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

/** Just the built-in rhythm; any other word ("a funky bass line") describes a part to write or recall. */
const isPlain = (t: string) => onlyFiller(t.replace(/\b(?:cong\w*|shakers?|bass|arp\w*|groove|line|rhythm|pattern|again|back|up|for|let me hear|hear|got|get|turn|throw)\b/g, " "));

/** Whole phrases that mean one thing. */
const PHRASES: [RegExp, ToolCall[]][] = [
  [/^(?:stop|stop all|stop everything|panic|kill it|kill everything|everybody stop)$/, one("stop_all")],
  [/^(?:undo|undo that|undo it|go back|take that back|put it back|revert|revert that|never mind|nevermind)$/, one("undo")],
  [/^(?:come |bring it |everybody )?back in$|^come back$|^bring it back$/, one("come_back")],
  [/^(?:what s|what is) (?:playing|on|going on)$/, one("status")],
  [/^(?:play|start|bring in|add|give me|put on) (?:me )?(?:a|some) (?:rhythm|groove)$/, one("rhythm", { pattern: "congas", on: true })],
  [/^go to sleep$/, one("stop_listening")],
  [/^(?:bring|put) (?:it|everything) all in$|^(?:play|start|bring in) (?:everything|all the rhythms|all rhythms)$/, one("rhythm", { pattern: "all", on: true })],
  [/^(?:let me add (?:my )?chords|add my chords|add (?:the )?chords i (?:show|sign|play))(?: to (?:the loop|that|it))?$/, one("chord_signs", { do: "add" })],
  [/^(?:swap|replace) (?:the )?chords(?: with my signs| i (?:show|sign))?$|^let me swap (?:the )?chords$/, one("chord_signs", { do: "swap" })],
  [/^(?:stop adding(?: chords| my chords)?|done adding(?: chords)?|that s (?:it|the loop)|keep the loop)$/, one("chord_signs", { do: "take over" })],
  [/^(?:keep|save) (?:this|that|it)(?: (?:one|part|bass|bass line|line|riff|beat))?$/, one("keep_part")],
  [/^(?:remove|take out|drop|delete) the last chord$/, one("remove_last_chord")],
];

/** The word inside a short sentence ("a bit louder please"). */
const NUDGES: [RegExp, string, number][] = [
  [/\b(?:louder|bigger|build it up|more intensity)\b|^ build $/, "Intensity", 25],
  [/\b(?:quieter|softer|bring it down|less intensity)\b/, "Intensity", -25],
  [/\bbrighter\b/, "Brightness", 25],
  [/\bdarker\b/, "Brightness", -25],
  [/\b(?:more reverb|more space)\b/, "Space", 25],
  [/\b(?:less reverb|less space|drier)\b/, "Space", -25],
  [/\bmore movement\b/, "Movement", 25],
  [/\bless movement\b/, "Movement", -25],
];
const KNOB_WORD: Record<string, string> = { intensity: "Intensity", volume: "Intensity", brightness: "Brightness", space: "Space", reverb: "Space", movement: "Movement" };

const FLATS: Record<string, string> = { Db: "C#", "D#": "Eb", Gb: "F#", "G#": "Ab", "A#": "Bb", Cb: "B", Fb: "E", "E#": "F", "B#": "C" };

function routeKey(t: string): ToolCall[] | null {
  const step = t.match(/\b(up|down) (?:a |one )?(whole|half)[ -]?(?:step|tone)\b/);
  if (step) return one("transpose", { semitones: (step[1] === "up" ? 1 : -1) * (step[2] === "whole" ? 2 : 1) });
  if (/\b(?:loop|progression)\b/.test(t)) return null; // "a sad loop in a minor" asks for more than the key
  const m = t.match(/\b(?:(key)(?: of| to)?|in|to|into) (?:the key of )?([a-g])(?: ?(#|sharp|flat))?(?: (major|minor))?\b/);
  if (!m || !(m[1] || m[4] || t.includes("the key of"))) return null;
  const spelled = m[2].toUpperCase() + (m[3] === "flat" ? "b" : m[3] ? "#" : "");
  const tonic = FLATS[spelled] ?? spelled;
  return (TONICS as readonly string[]).includes(tonic) ? one("set_key", { tonic, ...(m[4] ? { mode: m[4] } : {}) }) : null;
}

/** "drop out for four", "build over eight bars", "fade out". */
function routeOverBars(t: string): ToolCall[] | null {
  const length = t.match(/\b(?:for|over|in) (\w+)(?: (?:bars?|measures?))?\b/);
  const bars = length && number(length[1]) >= 1 ? { bars: number(length[1]) } : {};
  if (/\bfade (?:it |everything )?out\b/.test(t)) return one("fade_out", bars);
  if (!length && /\b(?:take|have|need) a break\b/.test(t)) return null; // perhaps they are tired
  if (/\b(?:drop out|lay out|break)\b/.test(t) || (/\b(?:drop|stop) everything\b/.test(t) && length)) return one("drop_out", bars);
  if (/\bbuild\b/.test(t) && length) return one("ramp_knob", { knob: "Intensity", value: 127, ...bars });
  if (/\b(?:bring it down|calm down|die down)\b/.test(t) && length) return one("ramp_knob", { knob: "Intensity", value: 30, ...bars });
  return null;
}

function routeKnob(t: string): ToolCall[] | null {
  const turned = t.match(/\b(turn up|raise|increase|boost|turn down|lower|reduce|decrease) (?:the |my )?(intensity|volume|brightness|space|reverb|movement) $/);
  if (turned) return one("set_knob", { knob: KNOB_WORD[turned[2]], change: /down|lower|reduce|decrease/.test(turned[1]) ? -25 : 25 });
  const m = t.match(/\b(intensity|volume|brightness|space|reverb|movement)\b(?: to| at)?(?: (\d{1,3})\b| (?:all the way |fully )?(up|down)\b| (max|full|zero|off)\b)/);
  if (!m) return null;
  const knob = KNOB_WORD[m[1]];
  if (m[2]) return one("set_knob", { knob, percent: Math.min(100, Number(m[2])) });
  if (m[4]) return one("set_knob", { knob, percent: /max|full/.test(m[4]) ? 100 : 0 });
  if (/all the way|fully/.test(t)) return one("set_knob", { knob, percent: m[3] === "up" ? 100 : 0 });
  return one("set_knob", { knob, change: m[3] === "up" ? 25 : -25 });
}

function routeWords(t: string): ToolCall[] | null {
  const phrase = t.trim().replace(/^(?:okay |ok |please |now |can you )+|(?: please| now)+$/g, "");
  const whole = PHRASES.find(([re]) => re.test(phrase));
  if (whole) return whole[1];

  const pat = patternIn(t);
  if (pat) {
    if (patternsIn(t).length > 1) return null; // "congas with a shaker on top": not just one of them
    if (pat !== "all" && /\b(?:stop|kill|cut|lose|mute) (?:just|only)\b/.test(t)) return one("rhythm", { pattern: pat, on: false });
    if (pat !== "all" && /\b(?:everything|all)(?: \w+)? (?:but|except)\b|\b(?:just|only) the\b/.test(t)) return one("rhythms_only", { pattern: pat });
    if (/\b(?:stop|drop|kill|cut|lose|mute|no more|without|take out|get rid of|remove|off)\b/.test(t)) return one("rhythm", { pattern: pat, on: false });
    if (pat !== "all" && /\b(?:start|play|bring in|bring back|add|give me|go|on|(?:put|bring|throw) .*(?:in|back))\b/.test(t) && isPlain(t)) return one("rhythm", { pattern: pat, on: true });
    return null;
  }
  const part = t.match(/\b(?:stop|drop|kill|cut|lose|no more) (?:the |that )?(riff|melody|lead|percussion|part)\b/);
  if (part) return one("stop_part", part[1] === "part" ? {} : { kind: kindIn(part[1]) });
  const vocabulary = t.match(/\b(?:use|switch to|load|open)(?: the| my)? (.+?) (?:vocabulary|signs|sign set|set)\b/);
  if (vocabulary) return one("use_vocabulary", { name: vocabulary[1] });

  const chord = t.match(/\bthe (one|two|three|four|five|six|seven|[1-7]) chord\b/) ?? t.match(/\b(?:chord|to the|go to|play the)\s+(one|two|three|four|five|six|seven|[1-7]|i{1,3}|iv|vi{0,2}|v)\b/);
  if (chord) return one("set_chord", { degree: DEGREE[chord[1]] });
  if (/\bchords? off\b|\bstop the chord\b/.test(t)) return one("chord_off");
  const drone = t.match(/\bdrone (on|off)\b/) ?? t.match(/\b(start|stop|add|play|bring in|lose|drop|(?:turn|switch) (?:on|off)) (?:the |a )?drone\b/);
  if (drone) return one("drone", { on: !/off|stop|lose|drop/.test(drone[1]) });
  const scene = t.match(/\bscene (\d|one|two|three|four|five|six|seven|eight)\b/);
  if (scene) return one("launch_scene", { scene: number(scene[1]) });

  const more = routeOverBars(t) ?? routeKey(t) ?? routeKnob(t);
  if (more) return more;
  const nudge = NUDGES.find(([re]) => re.test(t));
  return nudge ? one("set_knob", { knob: nudge[1], change: nudge[2] }) : null;
}
