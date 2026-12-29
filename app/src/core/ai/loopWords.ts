// Sentences about the loop made from what was just played: "loop that", "loop the last four bars",
// "take off the last layer", "stop the loop". Each has to be the whole request.
import { digits } from "../controls/words";
import type { ToolCall } from "./tools";

const PLAYED = "(?:that|this|it|those|these|what (?:i|we) (?:just )?(?:played|did)|what i (?:m|am|was) playing|(?:my|the|those|these|that) (?:chords?|phrase))";
const LOOP_THAT = new RegExp(`^(?:loop|repeat|keep (?:looping|repeating)) ${PLAYED}(?: (?:for me|again|over and over|round and round))?$|^keep ${PLAYED} going$|^(?:put|add) ${PLAYED} (?:on|in|into|to) (?:a|the|my) (?:loop|looper)$|^(?:make|turn) ${PLAYED} (?:into )?a loop$|^add (?:a|another|that|this|it as a) (?:loop )?layer$`);
const LAST_BARS = /^(?:loop|repeat) (?:the |my )?last (?:(\d+) )?(?:bars?|measures?)$|^(?:loop|repeat) (?:the |my )?last (\d+)$/;
const LESS = /^(?:take off|take away|take out|remove|drop|delete|lose|undo|peel off) (?:the |that |my )?(?:last |newest |top )?(?:loop )?layer$|^undo (?:the|that|my) loop$/;
const STOP = /^(?:stop|end|kill|drop|cut|lose|clear|no more) (?:the |my |that |this )?(?:loop|looper|looping)$|^(?:turn |switch )?(?:the |my )?loop(?:er)? off$|^stop looping(?: that| it| this)?$/;

export function findLoopCommand(request: string): ToolCall | null {
  const t = digits(request);
  const last = t.match(LAST_BARS);
  if (last) return { name: "loop_that", args: { bars: Number(last[1] ?? last[2] ?? 1) } };
  if (LOOP_THAT.test(t)) return { name: "loop_that", args: {} };
  if (LESS.test(t)) return { name: "remove_loop_layer", args: {} };
  return STOP.test(t) ? { name: "stop_loop", args: {} } : null;
}
