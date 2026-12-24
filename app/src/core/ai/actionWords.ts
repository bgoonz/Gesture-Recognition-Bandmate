// Sentences about the app itself: "go to Play", "clear the MIDI log", "signs fire while I drum",
// "pause". Each has to be the whole request, so none of them is found inside another sentence.
import { bare } from "../controls/words";
import { findLayerCommand } from "./layerWords";
import type { ToolCall } from "./tools";

type Rule = [RegExp, name: string, args: (m: RegExpMatchArray) => Record<string, unknown>];

/** Matched without "the" and "my". */
const RULES: Rule[] = [
  [/^(?:go|switch|change|move|get|take me|back)(?: back)?(?: over)? (?:to|into) (train|play)(?:ing)?(?: mode| tab| screen)?$|^(?:open )?(train|play) (?:mode|tab|screen)$/, "set_mode", (m) => ({ mode: m[1] ?? m[2] })],
  [/^(open|show|show me|go to|bring up|close|hide|leave|exit)(?: up)? settings?$/, "settings_panel", (m) => ({ open: !/close|hide|leave|exit/.test(m[1]) })],
  [/^(show|hide) actions(?: in (?:midi )?log)?$/, "show_actions", (m) => ({ on: m[1] === "show" })],
  [/^(?:turn |switch )?(?:(on|off) )?show actions(?: in (?:midi )?log)?(?: (on|off))?$/, "show_actions", (m) => ({ on: (m[1] ?? m[2]) !== "off" })],
  [/^(?:clear|empty|wipe) (midi|kazoo) (?:out )?log$/, "clear_log", (m) => ({ log: m[1] })],
  [/^signs (?:keep |are )?fir(?:e|ing) (?:while|when) (?:i|i m) (?:drum|play|drumming|playing)$/, "fix_signs", () => ({ problem: "fires while drumming" })],
  [/^signs? (?:get|gets|are|keep getting) missed$|^(?:it|bandmate) (?:keeps missing|misses) signs$/, "fix_signs", () => ({ problem: "gets missed" })],
  [/^undo (?:sign )?fix$/, "undo_sign_fix", () => ({})],
  [/^pause(?: music| everything| it| band| playing)?(?: for (?:one )?(?:second|moment|minute|bit))?$/, "pause", () => ({ on: true })],
  [/^(?:carry on|keep going|resume|unpause|continue)(?: playing| music| with it)?$/, "pause", () => ({ on: false })],
];

const MODIFIER = /^(?:(?:make|set|change|have|let) )?(?:the )?modifier (?:on|of|for) (.+?) (?:(?:to|should|now|be|do|mean|make it|is|means|does|makes it) )+(.+)$/;
const KEPT = /^play (?:the |my )?(?:kept|saved) part (?:called |named )?(.+)$/;

/** `request` is tidy and without politeness. */
export function findAppAction(request: string): ToolCall | null {
  const modifier = request.match(MODIFIER);
  if (modifier) return { name: "change_modifier", args: { sign: modifier[1], change: modifier[2] } };
  const kept = request.match(KEPT);
  if (kept) return { name: "play_kept_part", args: { name: kept[1] } };
  const words = bare(request);
  for (const [re, name, args] of RULES) {
    const m = words.match(re);
    if (m) return { name, args: args(m) };
  }
  return findLayerCommand(request);
}
