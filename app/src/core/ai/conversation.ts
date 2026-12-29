// Works out what a sentence means before any AI is asked: a question gets an answer, a request
// becomes tool calls, "a bit more" is about the last thing changed, and a name that fits two
// controls gets a question back. What it doesn't fully understand goes to the AI as a whole.
import { ACTIONS, findAction } from "../controls/actions";
import { actionBlocked, checkCalls, type Call, type Checked } from "../controls/calls";
import { control } from "../controls/catalogue";
import { findName, sentence } from "../controls/phrases";
import { answer, byHand, howDoI, howToChange, howToDo, isQuestion } from "../controls/questions";
import type { Touched } from "../controls/touched";
import type { Command, ControlContext, Source } from "../controls/types";
import { cannot } from "../controls/wording";
import { bare, digits, tidy, unwrap, wanted, withoutOpening } from "../controls/words";
import type { Sign } from "../signs/types";
import { findAppAction } from "./actionWords";
import type { Quantize } from "../clock/clock";
import { findModifierRequest, type ModifierRequest } from "./modifierWords";
import { mend, repair } from "./repair";
import { controlCalls, localRoute } from "./router";
import { timed } from "./timing";
import type { ToolCall } from "./tools";
import { unfinished } from "./unfinished";
import { toWrite } from "./writing";

/** answer: only say it; calls: do it, `when` it says to; ai: not understood here. `writing`: the music it asks the AI to write. */
export type Meaning = { kind: "answer"; text: string } | { kind: "calls"; calls: ToolCall[]; when?: Quantize } | { kind: "ai"; writing?: string };

/** How long "which one?" waits for an answer that needs no wake word. */
export const ANSWER_MS = 8000;
/** After this, "a bit more" no longer means the last control. */
const FOLLOW_UP_MS = 60_000;

const NOT = /\b(?:don t|dont|do not|does not|doesn t|didn t|did not|can t|cannot|won t|shouldn t|not|never(?! mind))\b/;
const STOP = /^(?:stop|stop it|stop all|stop everything|panic|kill it|kill everything|stop (?:all )?(?:the |all the )?(?:music|sound)|stop playing)$/;
const WHAT_WAS_THAT = /^(?:what was that|what did you (?:just )?(?:do|say|change)|say that again|what just happened|pardon)$/;
const AGAIN = /^(?:and )?(?:again|do (?:it|that) again|once more|one more time|same again)$/;
const PUT_BACK = /^(?:put it back|put that back|change it back|set it back)$/;
/** "A bit more" after "louder". */
const MORE = /^(?:and )?(?:a (?:little |tiny )?bit |a little |a lot |even |some )?(more|less)$/;
const WHAT_PLAYS = /^what (?:are you|are we|is it|is kazoo|s it) playing$/;
const onlyTells = (calls: readonly ToolCall[]) => calls.every((c) => c.name === "status" || c.name === "sign_modifiers");

/** One answer to "which one?": its name, other names, and what it means. */
interface Option {
  label: string;
  says: readonly string[];
  meaning: Extract<Meaning, { kind: "calls" }>;
}

interface Deps {
  context: ControlContext;
  touched: () => Touched | null;
  /** The signs a command may name. */
  signs: () => readonly Sign[];
  /** A last look before the AI is asked, e.g. for a part that was kept. */
  recall?: (text: string) => ToolCall[] | null;
  /** What the player taught Kazoo these words mean. Only asked for what no rule understands. */
  learned?: (text: string) => ToolCall[] | null;
  now: () => number;
}

export class Conversation {
  /** "Signs fire, or knob sensitivity?": what there is to choose from. */
  private which: { options: Option[]; until: number } | null = null;
  private lastReply = "";
  /** The knob that was nudged last, for "again" and "a bit more". */
  private knob: { call: ToolCall; at: number } | null = null;

  constructor(private readonly d: Deps) {}

  /** What Kazoo said, for "what was that?". */
  said(reply: string) {
    this.lastReply = reply;
  }

  /** A question is open, so the next words may answer it without the wake word. */
  get waiting() {
    return !!this.which && this.d.now() <= this.which.until;
  }

  /** Whether these words answer the open question. */
  answers = (raw: string) => !!this.chosen(tidy(raw));

  understand(raw: string, source: Source): Meaning {
    const t = mend(tidy(raw));
    const chosen = this.chosen(t);
    this.which = null; // answered, or something else was asked
    const byRule = chosen ?? this.meaning(t);
    const learned = byRule.kind === "ai" && this.d.learned?.(raw);
    const meaning: Meaning = learned ? { kind: "calls", calls: learned } : byRule;
    if (meaning.kind !== "calls") return meaning;
    // Half a command can be another command: "drop out for…" would drop out for good.
    if (unfinished(repair(t)) && !onlyTells(meaning.calls)) return say(`I only heard "${raw}". What should I do?`);
    const { ok, reply } = this.check(meaning.calls, source, meaning.when);
    if (!ok) return say(reply);
    const [call, ...others] = meaning.calls;
    this.knob = call.name === "set_knob" && !others.length && call.args.change !== undefined ? { call, at: this.d.now() } : null;
    return meaning;
  }

  /** All or none: one thing that can't be done, or that could mean two things, stops the whole request. */
  check = (calls: readonly Call[], source: Source, when?: Quantize): Checked => {
    const checked = checkCalls(calls, source, this.d.context);
    if (!checked.choices) return checked;
    return { ...checked, reply: this.ask(checked.choices.map((c) => ({ label: c.label, says: [], meaning: { kind: "calls", calls: c.calls, when } }))) };
  };

  private meaning(t: string): Meaning {
    const { request, asksIfItCan } = unwrap(t);
    if (STOP.test(request)) return { kind: "calls", calls: [{ name: "stop_all", args: {} }] };
    if (WHAT_WAS_THAT.test(request)) return say(this.lastReply || "I haven't done anything yet.");

    const last = this.recent();
    const it = last?.command.control;
    const question = withoutOpening(t);
    const modifier = NOT.test(request) ? null : ([question, request, repair(request)].map((q) => findModifierRequest(q, this.d.signs())).find(Boolean) ?? null);
    if (modifier) return this.aboutModifier(modifier, asksIfItCan);
    const reply = [question, request, repair(question)].map((q) => answer(q, this.d.context, it)).find(Boolean);
    if (reply) return say(reply);
    if (isQuestion(question)) return this.otherQuestion(question);
    if (NOT.test(request)) return this.negated(request);

    const hand = byHand(request);
    if (hand) return say(cannot(hand));
    const at = timed(request);
    if (at && !findName(repair(request))?.ids.includes("chord_changes_land")) return this.at(at.when, at.rest);

    const knob = this.knob && this.d.now() - this.knob.at < FOLLOW_UP_MS && (last?.at ?? -Infinity) < this.knob.at ? this.knob.call : null;
    if (knob && AGAIN.test(request)) return { kind: "calls", calls: [knob] };
    const more = knob && request.match(MORE);
    if (more) return { kind: "calls", calls: [{ ...knob, args: { ...knob.args, change: Math.abs(Number(knob.args.change)) * (more[1] === "more" ? 1 : -1) } }] };
    if (last && AGAIN.test(request)) return calls([last.command]);
    if (last?.source === "screen" && PUT_BACK.test(request)) return calls([{ do: "set", control: last.command.control, value: last.old }]);

    const own = findAppAction(request);
    if (own) return { kind: "calls", calls: [own] };

    const said = sentence(request, it) ?? sentence(repair(request), it);
    if (said && "how" in said) return say(howToChange(said.how, this.d.context, asksIfItCan));
    if (said && "which" in said) return say(this.ask(said.which.map(option)));
    if (said) return calls(said.commands);
    const about = ACTIONS.find((a) => a.asks?.test(bare(request)));
    if (about) return say(howToDo(about, this.d.context, asksIfItCan));

    const want = wanted(t);
    const routed = localRoute(t, this.d.signs()) ?? localRoute(request, this.d.signs()) ?? (want && localRoute(`play ${want}`, this.d.signs())) ?? this.d.recall?.(t);
    if (routed) return { kind: "calls", calls: routed };
    const writing = toWrite(request);
    if (!writing) return { kind: "ai" };
    const cantWrite = actionBlocked(findAction("play_part")!, this.d.context);
    return cantWrite ? say(cantWrite) : { kind: "ai", writing };
  }

  /** "Can you add a modifier to sign two?" names no change, so it gets an example. */
  private aboutModifier({ call, unclear }: ModifierRequest, asked: boolean): Meaning {
    const blocked = unclear && actionBlocked(findAction(unclear)!, this.d.context, asked);
    if (blocked) return say(blocked);
    return { kind: "calls", calls: [unclear === "add_modifier" && asked ? { ...call, args: { ...call.args, show: "example" } } : call] };
  }

  /** A request with its own timing. */
  private at(when: Quantize, rest: string): Meaning {
    if (when === "beat") return say(cannot("changes land right away or on the next bar, not on a beat"));
    const meaning = this.meaning(rest);
    if (meaning.kind !== "calls") return meaning;
    const waits = (c: ToolCall) => findAction(c.name)?.area === "music" || (c.args.control ?? "") === "time_signature" || c.name === "set_meter";
    if (when === "bar" && !meaning.calls.every(waits)) return say(cannot("only the music can wait for the next bar"));
    return { ...meaning, when };
  }

  /** A question about something other than a control: say what is playing, but never act on it. */
  private otherQuestion(question: string): Meaning {
    const words = howDoI(question);
    if (words && localRoute(words, this.d.signs())) return say(`Say “${words}”.`);
    if (WHAT_PLAYS.test(question)) return { kind: "calls", calls: [{ name: "status", args: {} }] };
    // "Are the congas on?" is about what "the congas on" would do.
    const about = question.replace(/^(?:is|are) /, "").replace(/ playing$/, " on");
    const routed = localRoute(question, this.d.signs()) ?? localRoute(about, this.d.signs());
    if (!routed) return { kind: "ai" };
    return { kind: "calls", calls: onlyTells(routed) ? routed : [{ name: "status", args: {} }] };
  }

  /** "Don't turn on the metronome" is not "turn on the metronome". */
  private negated(request: string): Meaning {
    const rest = request.replace(new RegExp(NOT, "g"), " ").replace(/^ *(?:i|you|we)\b|\b(?:say|said|want(?: you)?(?: to)?|yet|any ?more)\b/g, " ").replace(/ +/g, " ").trim();
    return [rest, `play ${rest}`].some((r) => findAppAction(r) || localRoute(r, this.d.signs())) ? say("OK, nothing changed.") : { kind: "ai" };
  }

  private recent(): Touched | null {
    const last = this.d.touched();
    return last && this.d.now() - last.at < FOLLOW_UP_MS ? last : null;
  }

  private ask(options: Option[]): string {
    this.which = { options, until: this.d.now() + ANSWER_MS };
    const [first, ...rest] = options.map((o) => o.label);
    return `${first[0].toUpperCase()}${first.slice(1)}, or ${rest.join(", or ")}?`;
  }

  private chosen(t: string): Option["meaning"] | null {
    if (!this.waiting) return null;
    const { options } = this.which!;
    const said = unwrap(t).request.replace(/^(?:the|i mean|i meant|it s) /, "");
    const words = digits(said).split(" ");
    if (words.length > 5) return null; // talk, not an answer
    const position = ["first", "second", "third"].findIndex((w) => words.includes(w));
    if (position >= 0) return options[position]?.meaning ?? null;
    const exact = options.filter((o) => digits(tidy(o.label)) === words.join(" "));
    if (exact.length === 1) return exact[0].meaning;
    const named = options.map((o) => new Set([o.label, ...o.says].flatMap((x) => digits(tidy(x)).split(" ")).flatMap((w) => [w, `${w}s`, w.replace(/s$/, "")])));
    const fits = options.filter((_, i) => words.some((w) => named[i].has(w) && !named.some((other, j) => j !== i && other.has(w))));
    return fits.length === 1 ? fits[0].meaning : null;
  }
}

const say = (text: string): Meaning => ({ kind: "answer", text });
const calls = (commands: Command[]): Option["meaning"] => ({ kind: "calls", calls: controlCalls(commands) });
/** A control to choose; its name is only capital at the start of the question. */
const option = (c: Command, i: number): Option => {
  const { label, says } = control(c.control);
  return { label: i ? label[0].toLowerCase() + label.slice(1) : label, says, meaning: calls([c]) };
};
