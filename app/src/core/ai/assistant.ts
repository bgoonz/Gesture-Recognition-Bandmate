// Kazoo: local router first, then an LLM that may only call the preset tools.
// The network call is injected (services/openrouter.ts), so this runs in tests without one.
import type { Sign } from "../signs/types";
import { nearestCommand } from "./repair";
import { localRoute } from "./router";
import { unfinished } from "./unfinished";
import { SYSTEM_PROMPT, TOOLS, type ToolCall, type ToolDef } from "./tools";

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

export interface AssistantDeps {
  complete: Complete;
  hasKey: () => boolean;
  model: () => string;
  execute: (name: string, args: Record<string, unknown>) => string;
  state: () => object;
  /** A last look before asking the AI, e.g. for a part that was kept. */
  recall?: (text: string) => ToolCall[] | null;
  /** The signs a command may name. */
  signs?: () => readonly Sign[];
  onEvent: (e: AssistantEvent) => void;
  now?: () => number;
  wait?: (ms: number) => Promise<void>;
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
  async ask(text: string): Promise<string> {
    const n = ++this.asked;
    const reply = await this.answer(text);
    this.d.onEvent({ kind: "assistant", text: reply, request: text, late: n !== this.asked });
    return reply;
  }

  private async answer(text: string): Promise<string> {
    this.d.onEvent({ kind: "user", text });
    const routed = localRoute(text, this.d.signs?.()) ?? this.d.recall?.(text) ?? null;
    if (!routed && unfinished(text)) {
      this.d.onEvent({ kind: "route", text: "the sentence breaks off, so nothing was changed" });
      return `I only heard "${text}". What should I do?`;
    }
    this.d.onEvent({ kind: "route", text: routed ? `understood locally: ${routed.map((c) => c.name).join(", ")}` : this.d.hasKey() ? `asking the AI (${this.d.model()})` : "needs the AI, but there is no OpenRouter key" });
    if (routed) return routed.map((c) => this.run(c.name, c.args)).join("; ");
    if (!this.d.hasKey()) {
      const near = nearestCommand(text);
      return near ? `Didn't catch that. Did you mean "${near}"?` : "I don't know that one yet. Try \"what can I say\", or add an OpenRouter key in Settings for free-form asks.";
    }
    if (this.calls >= this.maxCalls) return `AI request limit for this session reached (${this.maxCalls}). Reload the page to reset it.`;
    const gap = this.minGapMs - (this.now - this.lastCall);
    if (gap > 0) await (this.d.wait ?? ((ms) => new Promise((r) => setTimeout(r, ms))))(gap);
    this.lastCall = this.now;

    const controller = new AbortController();
    this.busy = controller;
    const messages: ChatMessage[] = [
      { role: "system", content: `${SYSTEM_PROMPT}\nCurrent state: ${JSON.stringify(this.d.state())}` },
      ...this.history.slice(-6),
      { role: "user", content: text },
    ];
    try {
      for (let round = 0; round < 3; round++) {
        this.calls++;
        const msg = await this.d.complete({ model: this.d.model(), messages, tools: TOOLS, signal: controller.signal });
        messages.push(msg);
        if (!msg.tool_calls?.length) {
          const reply = (msg.content || "Done.").trim();
          this.history.push({ role: "user", content: text }, { role: "assistant", content: reply });
          return reply;
        }
        for (const tc of msg.tool_calls) {
          let args: Record<string, unknown> = {};
          try {
            args = JSON.parse(tc.function.arguments || "{}");
          } catch {
            /* keep {} */
          }
          messages.push({ role: "tool", tool_call_id: tc.id, content: this.run(tc.function.name, args) });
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

  /** A stop always wins: cancel a request in flight so a late reply can't start music. */
  cancel() {
    this.busy?.abort();
  }

  private run(name: string, args: Record<string, unknown>) {
    let result: string;
    try {
      result = this.d.execute(name, args);
    } catch (e) {
      const { message } = e as Error;
      result = `error: ${message}`;
      this.d.onEvent({ kind: "error", text: message, code: typeof args.code === "string" ? args.code : undefined });
    }
    this.d.onEvent({ kind: "tool", text: `${name}(${JSON.stringify(args)}) → ${result}` });
    return result;
  }
}
