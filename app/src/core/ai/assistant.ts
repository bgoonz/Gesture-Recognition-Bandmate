// Kazoo: what it understands by itself first, then one question to an LLM, which only translates
// the request into calls. The app checks them, carries them out and words the reply.
// The network call is injected (services/openrouter.ts), so this runs in tests without one.
import type { Call, Checked } from "../controls/calls";
import type { Source } from "../controls/types";
import type { Undoable } from "../controls/undo";
import { cannot } from "../controls/wording";
import type { Quantize } from "../clock/clock";
import type { Conversation } from "./conversation";
import { nearestCommand } from "./repair";
import { unfinished } from "./unfinished";
import { SYSTEM_PROMPT, TOOLS, type ToolDef } from "./tools";

export interface ChatMessage {
  role: "system" | "user" | "assistant" | "tool";
  content: string | null;
  /** From a tool: the call this is the result of. */
  tool_call_id?: string;
  tool_calls?: { id: string; type: "function"; function: { name: string; arguments: string } }[];
}

export type Complete = (req: { model: string; messages: ChatMessage[]; tools: ToolDef[]; signal: AbortSignal }) => Promise<ChatMessage>;

/** user: the request; route: local or AI; writing: what the player has to wait for; tool: an action and its result; error: why one failed; assistant: the reply. */
export type AssistantEvent =
  /** The AI understood a request that made sense by itself, and all of it was done. */
  | { kind: "understood"; request: string; calls: readonly Call[]; text: string }
  | { kind: "user" | "route" | "writing" | "tool"; text: string }
  | { kind: "error"; text: string; /** An error about code it wrote: that code. */ code?: string }
  | { kind: "assistant"; text: string; /** The request it answers. */ request: string; /** Something newer was asked meanwhile. */ late: boolean };

/** One request: who made it, and what it has led to so far. */
export interface Run {
  source: Source;
  /** Changes to controls. */
  changes: Undoable[];
  /** The actions that were carried out. */
  did: string[];
  /** When to do it, if the request says so. */
  when?: Quantize;
}
export const newRun = (source: Source): Run => ({ source, changes: [], did: [] });

export interface AssistantDeps {
  complete: Complete;
  hasKey: () => boolean;
  model: () => string;
  execute: (name: string, args: Record<string, unknown>, run: Run) => string;
  state: () => object;
  /** Understands what doesn't need the AI, and checks what the AI wants. */
  conversation: Conversation;
  onEvent: (e: AssistantEvent) => void;
  now?: () => number;
  wait?: (ms: number) => Promise<void>;
}

const DIDNT_GET_THAT = "Didn't get that.";
export const CANCELLED = "Cancelled.";

/** The calls in the AI's answer; null when one can't be read. */
function readCalls(answer: ChatMessage): Call[] | null {
  const calls: Call[] = [];
  for (const { function: f } of answer.tool_calls ?? []) {
    try {
      const args: unknown = JSON.parse(f.arguments || "{}");
      if (typeof args !== "object" || args === null || Array.isArray(args)) return null;
      calls.push({ name: f.name, args: args as Call["args"] });
    } catch {
      return null;
    }
  }
  return calls;
}

export class Assistant {
  /** At most one AI request every minGapMs, and maxCalls per page load. */
  minGapMs = 500;
  maxCalls = 300;
  /** After this, an answer is too late to be of use while playing. */
  limitMs = 2500;
  /** Music takes longer to write; this includes the second try. */
  writeLimitMs = 12_000;
  calls = 0;
  private history: ChatMessage[] = [];
  private lastCall = -Infinity;
  private busy: AbortController | null = null;
  private asked = 0;

  constructor(private readonly d: AssistantDeps) {}

  private get now() {
    return this.d.now?.() ?? performance.now();
  }

  /** Handle one request (typed or spoken). Returns the reply. */
  async ask(text: string, run: Run = newRun("typed")): Promise<string> {
    const n = ++this.asked;
    this.cancel(); // an older request that is still with the AI
    const reply = await this.answer(text, run);
    if (n === this.asked) this.d.conversation.said(reply);
    this.d.onEvent({ kind: "assistant", text: reply, request: text, late: n !== this.asked });
    return reply;
  }

  private async answer(text: string, run: Run): Promise<string> {
    this.d.onEvent({ kind: "user", text });
    const meaning = this.d.conversation.understand(text, run.source);
    if (meaning.kind !== "ai") {
      this.d.onEvent({ kind: "route", text: meaning.kind === "calls" ? `understood locally: ${meaning.calls.map((c) => c.name).join(", ")}` : "answered locally" });
      return this.remember(text, meaning.kind === "calls" ? this.runAll(meaning.calls, { ...run, when: meaning.when }) : meaning.text);
    }
    if (unfinished(text)) {
      this.d.onEvent({ kind: "route", text: "the sentence breaks off, so nothing was changed" });
      return `I only heard "${text}". What should I do?`;
    }
    this.d.onEvent({ kind: "route", text: this.d.hasKey() ? `asking the AI (${this.d.model()})` : "needs the AI, but there is no OpenRouter key" });
    if (!this.d.hasKey()) {
      const near = nearestCommand(text);
      return near ? `I can't do that. Did you mean "${near}"?` : "I can't do that. Try \"what can you do?\", or add an OpenRouter key in Settings for free-form asks.";
    }
    const { writing } = meaning;
    if (writing) this.d.onEvent({ kind: "writing", text: `Writing ${writing}…` });
    if (this.calls >= this.maxCalls) return `AI request limit for this session reached (${this.maxCalls}). Reload the page to reset it.`;
    const controller = new AbortController();
    this.busy = controller; // from here on, so that a stop also cancels a request that is still waiting its turn
    const gap = this.minGapMs - (this.now - this.lastCall);
    if (gap > 0) await (this.d.wait ?? ((ms) => new Promise((r) => setTimeout(r, ms))))(gap);
    if (controller.signal.aborted) return CANCELLED;
    this.lastCall = this.now;
    try {
      const reply = await this.askAI(text, run, !!writing, controller);
      if (reply !== null) return this.remember(text, reply);
      return writing ? "That took too long to write. Ask again, or for something simpler." : DIDNT_GET_THAT;
    } catch (e) {
      const err = e as Error;
      if (err.name === "AbortError") return CANCELLED;
      this.d.onEvent({ kind: "error", text: err.message });
      return `AI problem: ${err.message}.`;
    }
  }

  /**
   * Do what the AI makes of the request. Music it wrote that can't be played goes back to it once, with the reason.
   * Null when it takes too long. Throws an AbortError when it was cancelled.
   */
  private async askAI(text: string, run: Run, writing: boolean, controller: AbortController): Promise<string | null> {
    const messages: ChatMessage[] = [
      { role: "system", content: `${SYSTEM_PROMPT}\nCurrent state: ${JSON.stringify(this.d.state())}` },
      ...this.history,
      { role: "user", content: text },
    ];
    let timer: ReturnType<typeof setTimeout> | undefined;
    const tooLate = new Promise<null>((resolve) => {
      timer = setTimeout(() => {
        resolve(null);
        controller.abort();
      }, writing ? this.writeLimitMs : this.limitMs);
    });
    const complete = async () => {
      this.calls++;
      const answer = await Promise.race([this.d.complete({ model: this.d.model(), messages, tools: TOOLS, signal: controller.signal }), tooLate]);
      if (answer) controller.signal.throwIfAborted(); // cancelled, but the answer came anyway
      return answer;
    };
    try {
      const first = await complete();
      if (!first) return null;
      const { reply, badMusic } = this.follow(first, run, text);
      if (!writing || !badMusic) return reply;
      const results = first.tool_calls!.map((c): ChatMessage => ({ role: "tool", tool_call_id: c.id, content: `Nothing was done. ${reply} Send every call again, corrected.` }));
      messages.push(first, ...results);
      const second = await complete();
      return second && this.follow(second, run, text).reply;
    } finally {
      clearTimeout(timer);
      if (this.busy === controller) this.busy = null;
    }
  }

  /** Do what the AI made of the request: all of it, or none. Only a question or a refusal is shown in its own words. */
  private follow(answer: ChatMessage, run: Run, request: string): { reply: string; badMusic?: boolean } {
    const calls = readCalls(answer);
    if (calls && !calls.length) return { reply: answer.content?.trim() || DIDNT_GET_THAT };
    const { ok, reply, refused }: Checked = calls ? this.d.conversation.check(calls, "ai") : { ok: false, reply: cannot("the AI's answer was garbled") };
    if (ok) {
      const before = run.did.length;
      const did = this.runAll(calls!, { ...run, source: "ai" });
      const answered = this.history.at(-1)?.content?.endsWith("?"); // so the words may only answer that question
      if (run.did.length - before === calls!.length && !answered) this.d.onEvent({ kind: "understood", request, calls: calls!, text: did });
      return { reply: did };
    }
    this.d.onEvent({ kind: "error", text: `${answer.tool_calls!.map((c) => `${c.function.name}(${c.function.arguments})`).join(", ")}: ${reply}`, code: typeof refused?.args.code === "string" ? refused.args.code : undefined });
    return { reply, badMusic: !calls || refused?.name === "play_part" };
  }

  /** The AI sees the last few requests and what came of them, including the ones it wasn't needed for. */
  private remember(text: string, reply: string): string {
    this.history = [...this.history, { role: "user", content: text } as const, { role: "assistant", content: reply } as const].slice(-6);
    return reply;
  }

  /** A stop always wins: cancel a request that is waiting or in flight so a late reply can't start music. */
  cancel() {
    this.busy?.abort();
  }

  private runAll = (calls: readonly Call[], run: Run) => calls.map((c) => this.run(c, run)).join("; ");

  private run({ name, args }: Call, run: Run): string {
    let result: string;
    try {
      result = this.d.execute(name, args, run);
      run.did.push(name);
    } catch (e) {
      const { message } = e as Error;
      result = cannot(message);
      this.d.onEvent({ kind: "error", text: message, code: typeof args.code === "string" ? args.code : undefined });
    }
    this.d.onEvent({ kind: "tool", text: `${name}(${JSON.stringify(args)}) → ${result}` });
    return result;
  }
}
