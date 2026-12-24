// Did the speaker stop mid-sentence? Recognizers end a sentence at every pause ("can you play" …
// "a rhythm in five eight"), so Kazoo waits for the rest of a command that is clearly missing
// something. A wrong guess here only costs a short wait: what was heard still runs after it.
import { findName } from "../controls/phrases";

const POLITE = /^(?:(?:ok|okay|so|now|hey|um|uh|please|and|then|also|can you|could you|would you|will you|i want you to|i want|let s|let us)\b ?)+/;
const VERB = "play|bring|put|add|make|give|start|write|switch|change|set|turn|let|go|call|rename|use|do";
const BARE_VERB = new RegExp(`^(?:${VERB})(?: me)?$`);
const VERB_AND_IT = /^(?:(?:make|put|change|set|switch|turn) (?:it|them|that|this|those)|put (?:it|that|this) on)$/;
const DANGLING = /\b(?:the|a|an|and|then|to|of|with|for|my|some|at|from|like|called|should|or|but|by|into)$/;
const IN_OR_ON = /\b(?:in|on|over)$/;
/** Commands that do end in "in" or "on": "come back in", "drone on". */
const PHRASAL = /\b(?:bring|put|throw|add|start|come|back|turn|drone|metronome|click|sevenths?|chords|keep|going|carry|what s)\b/;

/** "The congas on". */
const PLAYS_ON = /\b(?:congas?|shaker|bass|arp\w*|rhythms?|drums?|beat) on$/;

export function unfinished(raw: string): boolean {
  const t = raw.toLowerCase().replace(/[^a-z0-9#]+/g, " ").trim();
  if (!t) return false;
  const rest = t.replace(POLITE, "").trim();
  if (!rest || BARE_VERB.test(rest) || VERB_AND_IT.test(rest)) return true;
  if (/\bkey (?:(?:of|to|is) )?a$/.test(rest)) return false; // the key of A
  if (PLAYS_ON.test(rest)) return false;
  return DANGLING.test(rest) || (IN_OR_ON.test(rest) && !PHRASAL.test(rest) && !findName(rest)); // "turn both hands on"
}
