// Talking about modifiers: "add a modifier to sign two that makes it minor", "make sign two's
// modifier a seventh instead", "remove the minor modifier from sign two", "what modifiers can Stop have?"
import { bare } from "../controls/words";
import { CHORD_CHANGES } from "../music/theory";
import { changeWords, isChange } from "../signs/modifierNames";
import { kindOf } from "../signs/modifiers";
import { findSign, signsCalled } from "../signs/names";
import type { Sign } from "../signs/types";
import { SHOWN } from "./signWords";
import type { ToolCall } from "./tools";

export interface ModifierRequest {
  call: ToolCall;
  /** The action it is about, when it leaves out what the modifier should do, so that `call` only tells. */
  unclear?: "add_modifier" | "change_modifier";
}

const HAS = [
  /^(?:what|which) modifiers? (?:does|do) (.+?) (?:already |now )?have$/, /^(?:what|which) modifiers? (?:are|is) (?:there )?(?:on|for) (.+)$/, /^(?:does|do) (.+?) have (?:a|any) modifiers?$/,
  /^(?:is|are) there (?:a|any) modifiers? (?:on|for) (.+)$/, /^what (?:does|do) (.+?) s modifiers? (?:do|mean)$/, /^what (?:does|do) the modifiers? (?:on|of|for) (.+?) (?:do|mean)$/,
  /^(?:list|show|show me|tell me) the modifiers (?:on|of|for) (.+)$/,
];
const CAN_HAVE = [
  /^(?:what|which) (?:kinds? of )?modifiers? (?:can|could) (?:i|you|we) (?:add|put|give|use|have)(?: (?:to|on|for|with))? (.+)$/, /^(?:what|which) (?:kinds? of )?modifiers? (?:can|could) (.+?) (?:have|take|use|get)$/,
  /^what (?:can|could) (.+?) s modifiers? (?:do|be)$/, /^what (?:can|could) (?:a|the) modifiers? (?:on|of|for) (.+?) (?:do|be)$/, /^can (.+?) have (?:a|any) modifiers?$/,
];
const ADD = /^(?:(?:add|create|put|attach) (?:(?:a|an|the|another|one|more|new) )*|make (?:a|an|another)(?: new)? )(?:(.+?) )?modifier (to|on|onto|for|that|which) (.+)$/;
const GIVE = /^give (.+?) (?:a|an|another)(?: new)? (?:(.+?) )?modifier(?: (.+))?$/;
const NEEDS = /^(?:can )?(.+?) (?:needs|gets|have|should have|should get|wants) (?:a|an|another)(?: new)? (?:(.+?) )?modifier(?: (.+))?$/;
const CHANGE = "(?:(?:change|make|set|switch|turn|have|let) )?";
const CHANGE_ITS = new RegExp(`^${CHANGE}(.+?) s (?:(.+?) )?modifier(?: (.+))?$`);
const CHANGE_ON = new RegExp(`^${CHANGE}(?:the )?(?:(.+?) )?modifier (?:on|of|for) (.+)$`);
const REMOVE = "(?:remove|delete|get rid of|take(?: off| away| out)?|drop|lose) (?:(?:the|all|every|any|my|both) )*";
const REMOVE_FROM = new RegExp(`^${REMOVE}(?:(.+?) )?modifiers? (?:from|off|on|of|for) (.+)$`);
const REMOVE_ITS = new RegExp(`^${REMOVE}(.+?) s (?:(.+?) )?modifiers?$`);
const MAKE = new RegExp(`^(?:make|turn) (.+?) (?:into )?(?:a |an )?(${CHORD_CHANGES.join("|")}|miner)(?: chord)?$`);

/** `request` is tidy and without politeness. Null when it isn't about a modifier, or is only partly understood. */
export function findModifierRequest(request: string, signs: readonly Sign[]): ModifierRequest | null {
  const t = request.replace(SHOWN, "this sign");
  const isSign = (s: string) => signsCalled(signs, s).length > 0 || /^(?:the )?sign \w+$|^this sign$/.test(s);
  /** The sign at the start, and the rest. */
  const split = (words: string): [sign: string, rest: string] => {
    const all = words.split(" ");
    for (let n = all.length; n > 0; n--) if (isSign(all.slice(0, n).join(" "))) return [all.slice(0, n).join(" "), all.slice(n).join(" ")];
    const cut = words.match(/^(.+?) ((?:that|which|so|to|should|is|does|be|with|for) .+)$/);
    return cut ? [cut[1], cut[2]] : [words, ""];
  };
  const tell = (sign: string, show: string): ToolCall => ({ name: "sign_modifiers", args: { sign, show } });
  const act = (name: "add_modifier" | "change_modifier", sign: string, change = "", modifier = ""): ModifierRequest | null => {
    if ([sign, modifier, change.replace(/major and minor|minor and major/, "")].some((x) => / ?\b(?:and|then)\b/.test(x))) return null; // several requests
    if (modifier && !isChange(modifier)) return null;
    const words = changeWords(change);
    if (!bare(words).replace(/\b(?:that|which|makes?|it|to|should|be|is|instead|something|else|different)\b/g, "").trim()) return { call: tell(sign, "can have"), unclear: name };
    return { call: { name, args: { sign, change: words, ...(modifier && { modifier }) } } };
  };

  for (const re of HAS) if (re.test(t)) return { call: tell(t.match(re)![1], "has") };
  for (const re of CAN_HAVE) if (re.test(t)) return { call: tell(t.match(re)![1], "can have") };

  const remove = (sign: string, modifier = ""): ModifierRequest | null => (/\b(?:and|then)\b/.test(`${sign} ${modifier}`.replace(/major and minor/, "")) ? null : { call: { name: "remove_modifier", args: { sign, ...(modifier && { modifier }) } } });
  const from = t.match(REMOVE_FROM);
  if (from) return remove(from[2], from[1]);
  const its = t.match(REMOVE_ITS);
  if (its) return remove(its[1], its[2]);

  const add = t.match(ADD);
  if (add) {
    const [, before = "", link, after] = add;
    if (link !== "that" && link !== "which") {
      const [sign, rest] = split(after);
      return before && rest ? (/^(?:and|then)\b/.test(rest) ? null : act("add_modifier", sign, `${before} ${rest}`)) : act("add_modifier", sign, before || rest);
    }
    const last = after.match(/^(.+) (?:to|on|onto|for) (.+)$/);
    if (last && isSign(last[2])) return act("add_modifier", last[2], last[1]);
    const makes = after.match(/^(?:makes?|turns?) (.+)$/);
    const [sign, rest] = split(makes?.[1] ?? after);
    return isSign(sign) ? act("add_modifier", sign, rest) : null;
  }
  const give = t.match(GIVE) ?? t.match(NEEDS);
  if (give && (t.startsWith("give ") || isSign(give[1]))) return act("add_modifier", give[1], give[2] ?? give[3]);

  /** "from minor to seventh" also says which modifier it is about. */
  const change = (sign: string, modifier: string | undefined, to: string) => {
    const both = to.match(/^from (.+?) to (.+)$/);
    return both ? act("change_modifier", sign, both[2], both[1]) : act("change_modifier", sign, to, modifier);
  };
  const itsOwn = t.match(CHANGE_ITS);
  if (itsOwn && isSign(itsOwn[1])) return change(itsOwn[1], itsOwn[2], itsOwn[3] ?? "");
  const on = t.match(CHANGE_ON);
  if (on) {
    const [sign, rest] = split(on[2]);
    if (/^(?:is|are|was|were|does|do|did|will|should) /.test(t)) return { call: tell(sign, "has") }; // "is the minor modifier on sign two a seventh?"
    return change(sign, on[1], rest);
  }

  // "Make Stop minor": a chord sign could be given that modifier, any other sign can't.
  const make = t.match(MAKE);
  const sign = make && findSign(signs, make[1]);
  if (!sign) return null;
  return kindOf(sign.intent) === "chord" ? { call: tell(make![1], "can have"), unclear: "add_modifier" } : act("add_modifier", make![1], make![2]);
}
