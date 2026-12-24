// "On the next bar" and "right away" at an end of a request: when to do it, this once.
import type { Quantize } from "../clock/clock";

export interface Timed {
  /** The request without it. */
  rest: string;
  /** "beat": asked for, but there is no such timing. */
  when: Quantize;
}

const WHEN: [string, Quantize][] = [
  ["(?:right away|right now|straight away|immediately|instantly|at once)", "none"],
  ["(?:(?:on|at|from|with|in) )?(?:the )?next (?:bar|measure)", "bar"],
  ["(?:(?:on|at|from|with|in) )?(?:the )?next beat", "beat"],
];

export function timed(request: string): Timed | null {
  for (const [words, when] of WHEN) {
    const m = request.match(new RegExp(`^(.+?) ${words}$|^${words} (.+)$`));
    if (m) return { rest: m[1] ?? m[2], when };
  }
  return null;
}
