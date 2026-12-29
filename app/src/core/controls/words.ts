// Spoken words made easier to match: one spelling, no politeness, numbers as digits.

/** Lower case, no punctuation. "1.5" and "g#" stay whole; "what's" becomes "what s", "80%" "80 percent", "-20" "minus 20". */
export const tidy = (raw: string) =>
  raw.toLowerCase().replace(/%/g, " percent ").replace(/(^| )-(?=\d)/g, "$1minus ").replace(/(\d)\.(\d)/g, "$1_$2").replace(/[^a-z0-9#_]+/g, " ").replace(/_/g, ".").replace(/\bhundred and (?=[a-z])/g, "hundred ").trim();

const OPENING = "okay|ok|so|now|hey|um|uh|please|and|then|also|well|just|maybe|actually|kazoo";
/** Ways to ask for something. A request is a request, however it is phrased. */
const ASKING = "(?:would|do) you mind|why don t (?:you|we)|(?:can|won) t you|(?:can|could|would|will) you|(?:can|could|may) (?:i|we)(?: (?:have|get))?|how about|what about|i (?:want|need|d like|would like) you to|(?:i|we) (?:want|need|d like|would like) to|i wanna|(?:i|we) (?:want|need|d like|would like)|let s|go ahead and|(?:are you able|is it possible|would it be possible) (?:for you )?to|do you think you (?:can|could)";
const LEAD = new RegExp(`^(?:(?:${OPENING}|${ASKING}) )+`);
const TAIL = /(?: (?:please|for me|thanks|thank you|okay|ok|will you|would you|can you|could you))+$/;

/** "How about turning on…" asks for the same as "turn on…". */
const DOING: Record<string, string> = {
  turning: "turn", switching: "switch", putting: "put", setting: "set", playing: "play", bringing: "bring", stopping: "stop", starting: "start", adding: "add", making: "make", changing: "change",
  going: "go", dropping: "drop", killing: "kill", taking: "take", giving: "give", muting: "mute", pausing: "pause", opening: "open", closing: "close", clearing: "clear", fading: "fade", building: "build",
};

/** The request without its politeness, and whether it asked if Kazoo can. */
export function unwrap(t: string): { request: string; asksIfItCan: boolean } {
  return { request: t.replace(TAIL, "").replace(LEAD, "").replace(/^\w+ing\b/, (w) => DOING[w] ?? w).trim(), asksIfItCan: new RegExp(`^(?:(?:${OPENING}) )*(?:(?:can|could) (?:you|i|we)|are you able|is it possible|would it be possible|do you think you) `).test(t) };
}
/** What is left when a request only says what is wanted: "how about *some congas*", "let's hear the congas". */
export const wanted = (t: string) => (isRequest(withoutOpening(t)) ? unwrap(t).request.replace(/^(?:have|hear|get) (?!a break)/, "") : null);

/** "How about…" and "is it possible to…" start like questions, but ask for something. */
export const isRequest = (t: string) => new RegExp(`^(?:${ASKING}) `).test(t);
export const withoutOpening = (t: string) => t.replace(TAIL, "").replace(new RegExp(`^(?:(?:${OPENING}) )+`), "").trim();

/** "The", "my" and "a" say nothing about which value is meant. */
export const bare = (t: string) => t.replace(/\b(?:the|my|a|an|that|this|your|some)\b/g, " ").replace(/ +/g, " ").trim();

const ONES = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen"];
const TENS = ["twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"];
const one = (w: string | undefined) => (w === "oh" ? 0 : w === undefined ? -1 : ONES.indexOf(w));
const ten = (w: string | undefined) => (w !== undefined && TENS.includes(w) ? (TENS.indexOf(w) + 2) * 10 : -1);

/** Below a hundred: "ninety five", "twelve". */
function small(words: string[], at: number): { n: number; next: number } | null {
  const tens = ten(words[at]);
  if (tens >= 0) return one(words[at + 1]) > 0 && one(words[at + 1]) < 10 ? { n: tens + one(words[at + 1]), next: at + 2 } : { n: tens, next: at + 1 };
  return ONES.includes(words[at]) ? { n: one(words[at]), next: at + 1 } : null;
}

/** Numbers in words become digits: "one hundred twenty", "one twenty", "fifteen hundred", "one point five". */
export function digits(t: string): string {
  const words = t.replace(/\ba (?=hundred|thousand)/g, "one ").split(" ");
  const out: string[] = [];
  for (let i = 0; i < words.length; ) {
    const first = small(words, i);
    if (!first) {
      out.push(words[i++]);
      continue;
    }
    let { n, next } = first;
    if (words[next] === "thousand" || words[next] === "hundred") {
      n *= words[next++] === "thousand" ? 1000 : 100;
      const rest = small(words, next);
      if (rest) {
        n += rest.n;
        next = rest.next;
      }
    } else if (n > 0 && n < 10) {
      const rest = words[next] === "oh" && one(words[next + 1]) > 0 ? { n: one(words[next + 1]), next: next + 2 } : ten(words[next]) > 0 || one(words[next]) >= 10 ? small(words, next) : null; // "one oh five", "one twenty"
      if (rest) {
        n = n * 100 + rest.n;
        next = rest.next;
      }
    }
    if (words[next] === "point" && one(words[next + 1]) >= 0) {
      n = Number(`${n}.${one(words[next + 1])}`);
      next += 2;
    }
    out.push(String(n));
    i = next;
  }
  return out.join(" ");
}
