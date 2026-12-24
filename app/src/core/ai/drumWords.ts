// Drum requests understood without the AI: "a drum beat with kick, snare and hi-hats",
// "add a cowbell", "take out the hats", "kill the drums".
import { instrumentsIn } from "../strudel/drums";
import type { ToolCall } from "./tools";

const DRUMS = /\b(?:drum ?beats?|drum (?:part|groove|pattern|kit)|drums|beat)\b/;
const STOP = /\b(?:stop|kill|cut|lose|drop|mute|no more|take out|take away|remove|get rid of|without|turn off|switch off|off)\b/;
const ADD = /\b(?:add|bring in|put in|throw in|with)\b/;

/** `onlyFiller` says whether what is left asks for anything else; then it isn't ours. */
export function findDrums(t: string, onlyFiller: (t: string) => boolean): ToolCall | null {
  const { found, rest } = instrumentsIn(t);
  const named = DRUMS.test(rest);
  const plain = (s: string) => onlyFiller(s.replace(/\b(?:from|back|up|again|using|only|for|got|get|turn|instruments?|these|like|basic|simple|throw)\b/g, " ").replace(found.length ? /\bmore\b/g : "", " "));
  if (STOP.test(rest)) {
    if (!plain(rest.replace(STOP, " ").replace(DRUMS, " "))) return null;
    if (found.length) return ownWord(found, named) ? { name: "change_drums", args: { remove: found } } : null;
    return named ? { name: "stop_part", args: { kind: "drums" } } : null;
  }
  if (!plain(rest.replace(ADD, " ").replace(DRUMS, " "))) return null;
  // "Add a cowbell (to the drums)" joins the beat; "a drum beat with a cowbell" is a new one.
  if (/\badd\b/.test(rest) && found.length) return ownWord(found, named) ? { name: "change_drums", args: { add: found } } : null;
  if (named) return { name: "drum_beat", args: found.length ? { instruments: found } : {} };
  return found.length && ownWord(found, false) ? { name: "change_drums", args: { add: found } } : null;
}

/** Shaker and congas also have rhythms of their own: those words alone mean these. */
const ownWord = (found: string[], named: boolean) => named || found.some((i) => i !== "shaker" && i !== "congas");
