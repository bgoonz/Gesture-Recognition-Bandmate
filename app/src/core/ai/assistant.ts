// Kazoo: local router first, then an LLM that may only call the preset tools.
// The network call is injected (services/openrouter.ts), so this runs in tests without one.
import type { Source } from "../controls/types";
import type { Undoable } from "../controls/undo";
import { cannot } from "../controls/wording";
import type { Conversation } from "./conversation";
import { nearestCommand } from "./repair";
import { unfinished } from "./unfinished";
import { SYSTEM_PROMPT, TOOLS, type ToolDef } from "./tools";

export interface ChatMessage {
  role: "system" | "user" | "assistant" | "tool";
  content: string | null;
  tool_calls?: { id: string; type: "function"; function: { name: string; arguments: string } }[];
  tool_call_id?: string;
}

export type Complete = (req: { model: string; messages: ChatMessage[]; tools: ToolDef[]; signal: AbortSignal }) => Promise<ChatMessage>;

/** user: the request; route: local or AI; tool: an action and its result; error: why one failed; assistant: the reply. */
export type AssistantEvent =
  | { kind: "user" | "route" | "tool"; text: string }
  | { kind: "error"; text: string; /** An error about code it wrote: that code. */ code?: string }
  | { kind: "assistant"; text: string; /** The request it answers. */ request: string; /** Something newer was asked meanwhile. */ late: boolean };

/** One request: who made it, and the changes to controls it has led to so far. */
export interface Run {
  source: Source;
  changes: Undoable[];
}

export interface AssistantDeps {
  complete: Complete;
  hasKey: () => boolean;
  model: () => string;
  execute: (name: string, args: Record<string, unknown>, run: Run) => string;
  state: () => object;
  /** Understands what doesn't need the AI. */
  conversation: Conversation;
  onEvent: (e: AssistantEvent) => void;
  now?: () => number;
  wait?: (ms: number) => Promise<void>;
}

/** The AI's arguments for a tool, or what is wrong with them. */
function readArgs(name: string, json: string): Record<string, unknown> | string {
  let args: unknown;
  try {
    args = JSON.parse(json || "{}");
  } catch {
    return "the arguments were not valid JSON";
  }
  if (typeof args !== "object" || args === null || Array.isArray(args)) return "the arguments were not an object";
  const given = Object.keys(args);
  const needs = TOOLS.find((t) => t.function.name === name)?.function.parameters;
  const missing = needs?.required.filter((k) => !given.includes(k)) ?? [];
  if (missing.length) return `it needs ${missing.join(" and ")}`;
  if (needs?.minProperties && given.length < needs.minProperties) return `it needs ${Object.keys(needs.properties).join(" or ")}`;
  return args as Record<string, unknown>;
}

export class Assistant {
  /** At most one AI request every minGapMs, and maxCalls per page load. */
  minGapMs = 2000;
  maxCalls = 300;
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
  async ask(text: string, run: Run = { source: "typed", changes: [] }): Promise<string> {
    const n = ++this.asked;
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
      const reply = meaning.kind === "calls" ? meaning.calls.map((c) => this.run(c.name, c.args, run)).join("; ") : meaning.text;
      this.remember(text, reply);
      return reply;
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
    if (this.calls >= this.maxCalls) return `AI request limit for this session reached (${this.maxCalls}). Reload the page to reset it.`;
    const gap = this.minGapMs - (this.now - this.lastCall);
    if (gap > 0) await (this.d.wait ?? ((ms) => new Promise((r) => setTimeout(r, ms))))(gap);
    this.lastCall = this.now;

    const controller = new AbortController();
    this.busy = controller;
    const messages: ChatMessage[] = [
      { role: "system", content: `${SYSTEM_PROMPT}\nCurrent state: ${JSON.stringify(this.d.state())}` },
      ...this.history,
      { role: "user", content: text },
    ];
    try {
      for (let round = 0; round < 3; round++) {
        this.calls++;
        const msg = await this.d.complete({ model: this.d.model(), messages, tools: TOOLS, signal: controller.signal });
        messages.push(msg);
        if (!msg.tool_calls?.length) {
          const reply = (msg.content || "Done.").trim();
          this.remember(text, reply);
          return reply;
        }
        for (const tc of msg.tool_calls) {
          messages.push({ role: "tool", tool_call_id: tc.id, content: this.runFromAI(tc.function, run) });
        }
      }
      return "Done.";
    } catch (e) {
      const err = e as Error;
      if (err.name === "AbortError") return "Cancelled.";
      this.d.onEvent({ kind: "error", text: err.message });
      return `AI problem: ${err.message}.`;
    } finally {
      this.busy = null;
    }
  }

  /** The AI sees the last few requests, including the ones it wasn't needed for. */
  private remember(text: string, reply: string) {
    this.history = [...this.history, { role: "user", content: text } as const, { role: "assistant", content: reply } as const].slice(-6);
  }

  /** A stop always wins: cancel a request in flight so a late reply can't start music. */
  cancel() {
    this.busy?.abort();
  }

  /** A call the AI made. Arguments that are broken or missing are refused: guessing could silence the band. */
  private runFromAI({ name, arguments: json }: { name: string; arguments: string }, run: Run): string {
    const args = readArgs(name, json);
    if (typeof args !== "string") return this.run(name, args, { ...run, source: "ai" });
    this.d.onEvent({ kind: "error", text: `${name}: ${args}` });
    return `error: ${args}; nothing was done`;
  }

  private run(name: string, args: Record<string, unknown>, run: Run) {
    let result: string;
    try {
      result = this.d.execute(name, args, run);
    } catch (e) {
      const { message } = e as Error;
      result = run.source === "ai" ? `error: ${message}` : cannot(message); // the AI words its own reply; this one is shown as it is
      this.d.onEvent({ kind: "error", text: message, code: typeof args.code === "string" ? args.code : undefined });
    }
    this.d.onEvent({ kind: "tool", text: `${name}(${JSON.stringify(args)}) → ${result}` });
    return result;
  }
}
