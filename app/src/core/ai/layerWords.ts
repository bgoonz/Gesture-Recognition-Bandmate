// Sentences about whole layers and saved sections: "mute the bass", "turn the drums up a bit",
// "save this as the chorus", "back to the verse", "make it swing". Each has to be the whole request.
import type { Layer } from "../intents/intents";
import { kindIn, type PartKind } from "../rhythm/part";
import { spokenKey } from "../signs/names";
import type { ToolCall } from "./tools";

const LAYER_WORDS: [RegExp, Layer][] = [
  [/^(?:drums?|drum ?beat|beat)$/, "drums"],
  [/^percussion$/, "percussion"],
  [/^(?:bass|base)(?: ?line| part| groove)?$/, "bass"],
  [/^(?:riff|melody|lead|arpeggio)$/, "riff"],
  [/^(?:chords|chord (?:loop|progression)|progression)$/, "chords"],
  [/^loop(?:er)?$/, "loop"],
];
/** The layer some words name, without anything else. */
export const layerNamed = (words: string): Layer | undefined => LAYER_WORDS.find(([re]) => re.test(words.replace(/^(?:the|my|that|this) /, "")))?.[1];

/** Parts of a song, as people call them. */
const PART_OF_SONG = "(?:(?:first|second|third|last|final|big|quiet|pre|post) )?(?:intro|verse|chorus|bridge|outro|breakdown|interlude|refrain|middle eight|ending|section(?= \\w))(?: (?:one|two|three|four|five|six|\\d|[a-d]))?";
const SONG = new RegExp(`^${PART_OF_SONG}$`);
export const isPartOfSong = (words: string) => SONG.test(words);

const LOUD = "(louder|quieter|softer|up|down|higher|lower)";
const AMOUNT = "(?: (?:a )?(little bit|tiny bit|little|bit|touch|tad|lot|much|way))?";
const LOUDER = [
  new RegExp(`^(?:make |turn |bring |put |take )?(?<layer>.+?)${AMOUNT.replace("(l", "(?<before>l")} ${LOUD.replace("(", "(?<way>")}${AMOUNT.replace("(l", "(?<after>l")}$`),
  /^(?:a )?(?:(?<before>little bit|little|bit|touch|lot) )?(?<way>louder|quieter|softer|more|less) (?<layer>.+)$/,
  new RegExp(`^turn (?<way>up|down) (?<layer>.+?)${AMOUNT.replace("(l", "(?<after>l")}$`),
];
const STEP = (amount: string | undefined) => (!amount ? 25 : /lot|much|way/.test(amount) ? 50 : 15);

function loudness(t: string): ToolCall | null {
  for (const re of LOUDER) {
    const { layer: words = "", way = "", before, after } = t.match(re)?.groups ?? {};
    const layer = layerNamed(words);
    if (layer && layer !== "chords" && layer !== "loop") return { name: "layer_level", args: { layer, change: STEP(before ?? after) * (/louder|up|higher|more/.test(way) ? 1 : -1) } };
  }
  const exact = t.match(/^(?:set |turn |put )?(.+?)(?: (?:volume|level|loudness))? (?:to |at )?(\d{1,3})(?: percent)?$/);
  const layer = exact && layerNamed(exact[1]);
  return layer && layer !== "chords" && layer !== "loop" ? { name: "layer_level", args: { layer, percent: Math.min(150, Number(exact[2])) } } : null;
}

function muting(t: string): ToolCall | null {
  const m = t.match(/^(mute|unmute) (.+)$/);
  const back = t.match(/^bring back (.+)$/) ?? t.match(/^(?:bring |put )?(.+?) back(?: in| on)?$/);
  const layer = layerNamed(m?.[2] ?? back?.[1] ?? "");
  if (!layer || (back && layer === "drums")) return null; // "bring the drums back" also starts the last beat
  return { name: "mute_layer", args: { layer, muted: m?.[1] === "mute" } };
}

const SAVE = /^(?:save|keep|store|remember) (?:this|that|it|everything|what (?:s|is) playing|what (?:we|i|you) (?:have|ve got|re playing)) as (?:a |an |the |my )?(?:section (?:called |named )?)?(.+)$/;
const CALL = /^(?:(?:call|name) (?:this|that|it)|this is|that s|this will be) (?:the |my |a )?(.+)$/;
const KEEP_NAMED = /^(?:save|keep|store|remember) (?:this|that|the) (.+?) as (?:the |my |a )?(.+)$/;
const GO = /^(?:(?:go|jump|skip|switch|move|cut|get|take (?:it|me|us)|bring (?:it|us))(?: back| over)? (?:to|into)|back to|play|start|bring in|on to|into) (?:the |my |our )?(?:section (?=(?:called |named )?(?!one$|two$|three$|four$|five$|six$|\d$)))?(?:called |named )?(.+?)(?: section)?(?: again)?$/;

function sections(t: string): ToolCall | null {
  const named = t.match(KEEP_NAMED);
  const kind = named && layerNamed(named[1]);
  if (kind && kind !== "chords" && kind !== "loop") return { name: "keep_part", args: { kind: kind satisfies PartKind, name: named[2] } };
  const saved = t.match(SAVE)?.[1];
  // "Keep this as funky bass" names the bass line; anything else is a section.
  if (saved && !isPartOfSong(saved) && kindIn(saved)) return { name: "keep_part", args: { kind: kindIn(saved), name: saved } };
  const called = saved ?? t.match(CALL)?.[1];
  if (called && (saved || isPartOfSong(called))) return { name: "save_section", args: { name: called } };
  const to = t.match(GO)?.[1];
  return to && isPartOfSong(to) ? { name: "play_section", args: { name: to } } : null;
}

const SWING_ON = /^(?:(?:make |let )?(?:it|this|that|everything|the (?:beat|drums|rhythm)) swing|swing (?:it|that|this|the (?:beat|drums|rhythm))|(?:add|put in|play (?:it )?with|with|give (?:it|me|us)) (?:(some|a bit of|a little bit of|a little|a touch of|a lot of|lots of|heavy|hard|light) )?swing|(some|a bit of|a little bit of|a little|a touch of|a lot of|lots of|heavy|hard|light) swing|swing|(?:turn |switch )?(?:the )?swing on|turn on (?:the )?swing)$/;
const SWING_OFF = /^(?:(?:no|no more|stop|stop the|lose the|kill the|without|without the) swing|stop swinging|(?:turn |switch )?(?:the )?swing off|turn off (?:the )?swing|(?:play |make |go |keep )?(?:it )?straight(?: again| time)?|straighten (?:it|that)(?: out)?)$/;

function swing(t: string): ToolCall | null {
  const on = t.match(SWING_ON);
  if (!on && !SWING_OFF.test(t)) return null;
  const amount = on?.[1] ?? on?.[2] ?? "";
  const value = !on ? 0 : /lot|heavy|hard/.test(amount) ? 100 : /bit|little|touch|light/.test(amount) ? 30 : 60;
  return { name: "control", args: { do: "set", control: "swing", value } };
}

const RENAME = /^(?:rename|change the name of) (?:the |my )?(?:(kept part|saved part|part|section) )?(?:called |named )?(.+?) (?:to|as) (.+)$/;
/** Without the word "part" or "section", only when `known` says the name is one. */
function renaming(t: string, known: (name: string) => boolean = () => false): ToolCall | null {
  const m = t.match(RENAME);
  return m && (m[1] || known(m[2])) ? { name: "rename_saved", args: { name: m[2], new_name: m[3] } } : null;
}

/** `t` is tidy and without politeness. */
export const findLayerCommand = (t: string): ToolCall | null => renaming(t) ?? sections(t) ?? swing(t) ?? muting(t) ?? loudness(t);

/** Sentences that need to know what was saved: any name can be one. */
export function findSavedCommand(t: string, saved: { sections: readonly string[]; parts: readonly string[] }): ToolCall | null {
  const has = (names: readonly string[], name: string) => names.some((n) => spokenKey(n) === spokenKey(name));
  const rename = renaming(t, (name) => has([...saved.sections, ...saved.parts], name));
  if (rename) return rename;
  const to = t.match(GO)?.[1];
  return to && has(saved.sections, to) ? { name: "play_section", args: { name: to } } : null;
}
