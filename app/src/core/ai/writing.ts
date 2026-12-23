// Is this a request for new music, which the AI has to write? That takes longer than turning a
// sentence into commands, so it gets more time and a caption that says what the wait is for.
// Only asked about sentences the local rules didn't take, so a layer's name is enough.

const LAYERS: [RegExp, string][] = [
  [/\b(?:bass ?lines?|bass|base ?line)\b/, "a bass line"],
  [/\b(?:drums?|drum ?beats?|beats?|fills?)\b/, "a drum part"],
  [/\bpercussion\b/, "a percussion part"],
  [/\b(?:riffs?|hooks?|licks?|stabs)\b/, "a riff"],
  [/\b(?:melody|melodies|lead|solo|tune)\b/, "a melody"],
  [/\b(?:grooves?|parts?|layers?)\b/, "a new part"],
];
/** "Make it busier": rewrites what is playing. */
const STYLE = /\b(?:funk(?:y|ier)|busier|sparser|simpler|groovier|jazz(?:y|ier)|syncopated|swing(?:ing)?|evolv(?:e|es|ing))\b/;
/** Asks for less, or for something about a part that exists. */
const NOT_NEW = /^(?:stop|kill|cut|lose|drop|mute|remove|take out|get rid of|turn (?:off|down|up)|keep|save|delete|put (?:that|this|it))\b/;

/** What has to be written, in a few words, or null. `request` is tidy and without politeness. */
export function toWrite(request: string): string | null {
  if (NOT_NEW.test(request)) return null;
  return LAYERS.find(([re]) => re.test(request))?.[1] ?? (STYLE.test(request) ? "a new part" : null);
}
