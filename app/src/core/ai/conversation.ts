// Works out what a sentence means before any AI is asked: a question gets an answer, a request
// becomes tool calls, "a bit more" is about the last thing changed, and a name that fits two
// controls gets a question back. What it doesn't fully understand goes to the AI as a whole.
import { control } from "../controls/catalogue";
import { plan } from "../controls/gate";
import { sentence } from "../controls/phrases";
import { answer, byHand, howToChange, isQuestion } from "../controls/questions";
import type { Touched } from "../controls/touched";
import { toCommands } from "../controls/tools";
import type { Command, ControlContext, Source } from "../controls/types";
import { cannot } from "../controls/wording";
import { tidy, unwrap, withoutOpening } from "../controls/words";
import type { Sign } from "../signs/types";
import { repair } from "./repair";
import { controlCalls, localRoute } from "./router";
import type { ToolCall } from "./tools";

/** answer: only say it; calls: do it; ai: not understood here. */
export type Meaning = { kind: "answer"; text: string } | { kind: "calls"; calls: ToolCall[] } | { kind: "ai" };

/** How long "which one?" waits for an answer that needs no wake word. */
export const ANSWER_MS = 8000;
/** After this, "a bit more" no longer means the last control. */
const FOLLOW_UP_MS = 60_000;

const NOT = /\b(?:don t|dont|do not|does not|doesn t|not|never(?! mind))\b/;
const STOP = /^(?:stop|stop it|stop all|stop everything|panic|kill it|kill everything)$/;
const WHAT_WAS_THAT = /^(?:what was that|what did you (?:just )?(?:do|say|change)|say that again|what just happened|pardon)$/;
const AGAIN = /^(?:again|do (?:it|that) again|once more|one more time|same again)$/;
const PUT_BACK = /^(?:put it back|put that back|change it back|set it back)$/;
const ONLY_TELLS = new Set(["status"]);

interface Deps {
  context: ControlContext;
  touched: () => Touched | null;
  /** The signs a command may name. */
  signs: () => readonly Sign[];
  /** A last look before the AI is asked, e.g. for a part that was kept. */
  recall?: (text: string) => ToolCall[] | null;
  now: () => number;
}

export class Conversation {
  /** "Signs fire, or knob sensitivity?": the commands to choose from. */
  private which: { commands: Command[]; until: number } | null = null;
  private lastReply = "";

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
    const t = tidy(raw);
    const chosen = this.chosen(t);
    this.which = null; // answered, or something else was asked
    const meaning = chosen ? calls([chosen]) : this.meaning(t, raw);
    if (meaning.kind !== "calls") return meaning;
    // All or none: one control that can't be changed stops the whole sentence, music included.
    const { ok, reply } = plan(meaning.calls.flatMap((c) => toCommands(c.name, c.args) ?? []), source, this.d.context);
    return ok ? meaning : say(reply);
  }

  private meaning(t: string, raw: string): Meaning {
    const { request, asksIfItCan } = unwrap(t);
    if (STOP.test(request)) return { kind: "calls", calls: [{ name: "stop_all", args: {} }] };
    if (WHAT_WAS_THAT.test(request)) return say(this.lastReply || "I haven't done anything yet.");

    const last = this.recent();
    const it = last?.command.control;
    const question = withoutOpening(t);
    const reply = [question, request, repair(question)].map((q) => answer(q, this.d.context, it)).find(Boolean);
    if (reply) return say(reply);
    if (isQuestion(question)) return this.otherQuestion(question);
    if (NOT.test(t)) return this.negated(raw);

    const hand = byHand(request);
    if (hand) return say(cannot(hand));
    if (last && AGAIN.test(request)) return calls([last.command]);
    if (last?.source === "screen" && PUT_BACK.test(request)) return calls([{ do: "set", control: last.command.control, value: last.old }]);

    const said = sentence(request, it) ?? sentence(repair(request), it);
    if (said && "how" in said) return say(howToChange(said.how, this.d.context, asksIfItCan));
    if (said && "which" in said) return this.ask(said.which);
    if (said) return calls(said.commands);
    const routed = localRoute(raw, this.d.signs()) ?? localRoute(request, this.d.signs()) ?? this.d.recall?.(raw);
    return routed ? { kind: "calls", calls: routed } : { kind: "ai" };
  }

  /** A question about something other than a control: say what is playing, but never act on it. */
  private otherQuestion(question: string): Meaning {
    // "Are the congas on?" is about what "the congas on" would do.
    const about = question.replace(/^(?:is|are) /, "").replace(/ playing$/, " on");
    const routed = localRoute(question, this.d.signs()) ?? localRoute(about, this.d.signs());
    if (!routed) return { kind: "ai" };
    return { kind: "calls", calls: routed.every((c) => ONLY_TELLS.has(c.name)) ? routed : [{ name: "status", args: {} }] };
  }

  /** "Don't turn on the metronome" is not "turn on the metronome". */
  private negated(raw: string): Meaning {
    const rest = tidy(raw).replace(new RegExp(NOT, "g"), " ").replace(/ +/g, " ").trim();
    return localRoute(rest, this.d.signs()) ? say("OK, nothing changed.") : { kind: "ai" };
  }

  private recent(): Touched | null {
    const last = this.d.touched();
    return last && this.d.now() - last.at < FOLLOW_UP_MS ? last : null;
  }

  private ask(commands: Command[]): Meaning {
    this.which = { commands, until: this.d.now() + ANSWER_MS };
    const [first, ...rest] = commands.map((c) => control(c.control).label);
    return say(`${first}, or ${rest.map((x) => x[0].toLowerCase() + x.slice(1)).join(", or ")}?`);
  }

  private chosen(t: string): Command | null {
    if (!this.waiting) return null;
    const { commands } = this.which!;
    const words = unwrap(t).request.replace(/^(?:the|i mean|i meant|it s) /, "").split(" ");
    if (words.length > 5) return null; // talk, not an answer
    const position = ["first", "second", "third"].findIndex((w) => words.includes(w));
    if (position >= 0) return commands[position] ?? null;
    const named = commands.map((c) => new Set([control(c.control).label, ...control(c.control).says].flatMap((x) => tidy(x).split(" ")).flatMap((w) => [w, `${w}s`, w.replace(/s$/, "")])));
    const fits = commands.filter((_, i) => words.some((w) => named[i].has(w) && !named.some((other, j) => j !== i && other.has(w))));
    return fits.length === 1 ? fits[0] : null;
  }
}

const say = (text: string): Meaning => ({ kind: "answer", text });
const calls = (commands: Command[]): Meaning => ({ kind: "calls", calls: controlCalls(commands) });
