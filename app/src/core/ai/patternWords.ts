import type { PatternId } from "../intents/intents";

// "cong" also catches how recognizers write congas: Congos, Congress.
const PATTERN_WORDS: [string, PatternId | "all"][] = [["shaker", "shaker"], ["cong", "congas"], ["bass", "bassGroove"], ["arp", "arp"], ["rhythm", "all"]];

/** All the rhythms a sentence names. */
export const patternsIn = (t: string) => PATTERN_WORDS.filter(([w]) => new RegExp(`\\b${w}`).test(t)).map(([, id]) => id);
/** The rhythm a sentence names ("all" for just "rhythm"), or undefined. */
export const patternIn = (t: string) => PATTERN_WORDS.find(([w]) => new RegExp(`\\b${w}`).test(t))?.[1];
