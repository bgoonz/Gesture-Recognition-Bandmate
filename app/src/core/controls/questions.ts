// Questions about the controls. They are answered from the control list and never change anything.
import { control, CONTROLS } from "./catalogue";
import { findName, optionFor } from "./phrases";
import type { Control, ControlContext, Value } from "./types";
import { cannot, choices, fact, notByVoice, onlyInTrain, orList, valueText } from "./wording";
import { bare, digits, isRequest } from "./words";

/** Starts like a question about how things are, so it never means "do it". */
export const isQuestion = (t: string) => /^(?:is|are|was|were|am|what|whats|which|how|why|who|does|did|has|(?:when|where) (?:is|are|do|does|did|will)|do (?:you|i|we|they|my|signs))\b/.test(t) && !isRequest(t);

const quoted = (items: readonly string[]) => orList(items.map((x) => `“${x}”`));

/** Two things to say that set this control. */
export function examples(c: Control): string[] {
  const name = c.says[0];
  if (c.kind === "on/off") return [`${name} on`, `${name} off`];
  if (c.kind === "number") return [`${name} ${c.default + 3 * c.nudge}`, c.alone && c.up ? c.up[0] : `${name} up`];
  return c.options.slice(0, 2).map((o) => `${name} ${o.value.toLowerCase()}`);
}

/** Every kind of thing to say about it. */
function forms(c: Control): string {
  const name = c.says[0];
  const more = c.kind === "number" ? [`${name} up ${c.nudge}`, "a bit less", `${name} all the way up`, ...(c.scales ? ["half time"] : []), `${name} back to normal`] : c.kind === "on/off" ? [`toggle ${name}`] : [`${name} back to normal`];
  return `${choices(c)}. Say ${quoted([...examples(c), ...more])}.`;
}

/** Why it can't be changed by voice now, or null. `asked`: it was a question, not a request. */
function blocked(c: Control, ctx: ControlContext, asked = true): string | null {
  if (c.voice === "never") return notByVoice(c);
  if (c.voice === "train" && ctx.mode === "play") return onlyInTrain(c);
  const reason = c.ready?.(ctx, c.get(ctx));
  if (!reason) return null;
  return asked ? `Not right now: ${reason}.` : cannot(reason);
}

/** "Can you change the tempo?", or "change the tempo" without saying to what. */
export function howToChange(id: string, ctx: ControlContext, asked: boolean): string {
  const c = control(id);
  const say = `Say ${quoted(examples(c))}.`;
  return blocked(c, ctx, asked) ?? (asked ? `Yes. ${say}` : `${fact(c, c.get(ctx))}. ${say}`);
}

const AREAS = {
  music: () => `Music: ${quoted(["bring in the congas", "play a one four five", "drop out for four bars"])}`,
  settings: () => `Settings: ${quoted(["tempo 120", "metronome on", "seventh chords off"])}`,
  signs: () => `Signs: ${quoted(["put that on sign one", "sign one is called verse"])}`,
  app: () => `The app: ${quoted(["what's playing", "undo", "stop listening"])}`,
};

export const whatICanDo = () => `${Object.values(AREAS).map((x) => x()).join(". ")}. For one thing, ask “what can you do with tempo?”`;

function aboutArea(words: string): string | null {
  if (/^(?:music|drums|rhythms?|chords|sounds?)$/.test(words)) return `${AREAS.music()}.`;
  if (/^(?:settings?|controls)$/.test(words)) return `By voice: ${CONTROLS.filter((c) => c.voice !== "never").map((c) => c.label).join(", ")}.`;
  if (/^(?:signs?|hand signs?|gestures?)$/.test(words)) return `${AREAS.signs()}.`;
  return /^(?:app|bandmate|program)$/.test(words) ? `${AREAS.app()}.` : null;
}

const HELP = /^(?:what (?:else )?can you do|what do you do|what can i (?:say|do|ask)|help|help me)$/;
const CAN_BE = /^(?:what are|what s|which are|tell me|list) (?:choices|options)(?: (?:for|of|with) @)?$|^(?:what are|what|which) @ (?:choices|options)(?: are there)?$|^(?:what|which(?: \w+)?) can (?:@ be|@ do|@ control|(?:i|you|we) (?:set|put|change|switch|turn|make) @(?: to| on)?)$/;
const ENDS = /^how (high|low|fast|slow|far|long|short|much|strict) (?:can|does|will) (?:@|it) (?:go|be|get)$|^what (?:is|s) (highest|lowest|maximum|minimum|max|min|fastest|slowest|range)(?: (?:of|for))?(?: @)?(?: range)?$|^what (?:is|s) @ range$/;
const VALUE = /^(?:what|whats|how) (?:(?:is|s|was|are) )?(?:it )?@(?: (?:is it|are we|is this|is that|is|are|does it|set|now|at|on|in|to|right|currently|like|controls?))*$|^what (?:does|do) @(?: controls?| do| on)?$|^(?:is|are|was|were) @.*$|^(?:is|are) (?:it|we|you) (?:on |in |at |using )?@$|^(?:does|do) (?:signs |you |we |i )?@.*$|^(?:check|read|say) @$|^@ (?:is|are) (?:what|now)$/;
const EXPLAIN = /^what (?:does|do) @ (?:do|mean)$|^what (?:is|are|s) @ for$/;
const HOW_TO = /^(?:how (?:do|can|would|could) (?:i|you|we)|what do i say to|how to) (?:change|set|control|adjust|turn|switch|use|move)(?: (?:on|off|up|down))? @(?: (?:on|off|up|down))?$|^what can (?:you|i) (?:do|say) (?:with|about|to|for) @$|^(?:is|are) @ something you can change$/;

/**
 * The answer to a question about a control, or null when it isn't one.
 * `t` is tidy and without "okay, so"; `it` is the control touched last.
 */
export function answer(t: string, ctx: ControlContext, it?: string): string | null {
  const asked = t.replace(/^(?:(?:can|could|would) you )?(?:tell me|let me know|show me|do you know|i wonder|remind me)(?: about)? /, "");
  const told = asked !== t;
  if (HELP.test(asked)) return whatICanDo();
  const area = asked.match(/^what can you do (?:with|about|to|for|in) (.+)$/);
  const inArea = area && aboutArea(bare(area[1]));
  if (inArea) return inArea;

  const named = findName(asked);
  let s = bare(named?.rest ?? asked);
  if (told) s = s.replace(/^@$/, "what is @").replace(/^(?:if|whether) @ (?:is|are)\b/, "is @").replace(/^(?:if|whether) /, "is ");
  if (!named && /^how fast is (?:it|this|that|song|music)$/.test(s)) return answer("what is tempo", ctx);
  if (!named && it) s = s.replace(/^what (?:is|s) it(?: (?:on|at|set to|now))*$/, "what is @").replace(/^(is|are) (?:it|that|they) (on|off)$/, "$1 @ $2");
  const ids = named?.ids ?? (it ? [it] : []);
  if (!ids.length) return null;
  const each = (say: (c: Control) => string) => ids.map((id) => say(control(id))).join(". ");

  if (CAN_BE.test(s)) return `${each(choices)}.`;
  const end = s.match(ENDS);
  if (end) return `${each((c) => (c.kind === "number" ? ends(c, end[1] ?? end[2] ?? "") : choices(c)))}.`;
  if (!s.includes("@")) return null;
  if (HOW_TO.test(s)) return ids.map((id) => blocked(control(id), ctx) ?? forms(control(id))).join(" ");
  if (EXPLAIN.test(s)) return ids.map((id) => `${control(id).label}: ${control(id).help}`).join(" ");
  if (VALUE.test(s)) return `${each((c) => yesOrNo(c, s, c.get(ctx)) + fact(c, c.get(ctx)))}.`;
  return null;
}

/** "Is the key E minor?" gets a yes or no first; other questions get "". */
function yesOrNo(c: Control, question: string, now: Value): string {
  const asked = question.match(/^(?:is|are) @ (?:set to |at |in )?(.+)$/)?.[1];
  if (!asked) return "";
  const value = c.kind === "on/off" ? { on: true, off: false }[asked] : c.kind === "choice" ? optionFor(c, asked) : Number(digits(asked));
  const real = c.kind === "choice" ? c.options.some((o) => o.value === value) : value !== undefined && !Number.isNaN(value);
  return real ? (value === now ? "Yes. " : "No. ") : "";
}

function ends(c: Extract<Control, { kind: "number" }>, word: string): string {
  if (/^(?:high|fast|long|highest|maximum|max|fastest)$/.test(word)) return `${c.label} goes up to ${valueText(c, c.max)}`;
  if (/^(?:low|slow|short|strict|lowest|minimum|min|slowest)$/.test(word)) return `${c.label} goes down to ${valueText(c, c.min)}`;
  return choices(c);
}

/** Things that are only done by hand, for someone who asks for them. */
const BY_HAND: [RegExp, string][] = [
  [/\b(?:delete|remove|clear|erase|forget)(?: (?:the|my|this|that|a|all|last|every|of|these))* (?:signs?|kept parts?)\b/, "deleting is only done by hand, in Train"],
  [/\b(?:record|teach|train|learn)\b.*\bsigns?\b/, "a sign is recorded by hand, with its Record button in Train"],
  [/\b(?:save|load|open|export|import)\b.*\bfiles?\b/, "files are saved and loaded by hand, in Train"],
  [/\b(?:start|open|turn on|switch on)\b.*\bcamera\b/, "press “Start camera + sound” at the top"],
  [/\b(?:ai|api|open ?router) key\b/, "type the AI key in Settings yourself"],
];
export const byHand = (t: string): string | null => BY_HAND.find(([re]) => re.test(t))?.[1] ?? null;
