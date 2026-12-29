// The app's own code makes the requests here, so the two can't drift apart unnoticed.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { ChatMessage } from "../../app/src/core/ai/assistant";
import { SYSTEM_PROMPT, TOOLS } from "../../app/src/core/ai/tools";
import { CONTROLS } from "../../app/src/core/controls/catalogue";
import { openRouterComplete } from "../../app/src/services/openrouter";
import { errorOf, startServer } from "./server";

let s: Awaited<ReturnType<typeof startServer>>;
let me: Awaited<ReturnType<typeof s.signIn>>;
beforeAll(async () => {
  s = await startServer({ vars: { AI_PER_MINUTE: "1000", AI_PER_DAY: "1000" } });
  me = await s.signIn();
});
afterAll(() => s.close());
beforeEach(() => void (s.standIns.asked.length = 0));
afterEach(() => vi.unstubAllGlobals());

const HAIKU = "anthropic/claude-haiku-5.5";
const messages: ChatMessage[] = [
  { role: "system", content: SYSTEM_PROMPT },
  { role: "user", content: "make it funky" },
  { role: "assistant", content: null, tool_calls: [{ id: "1", type: "function", function: { name: "play_part", arguments: "{}" } }] },
  { role: "tool", tool_call_id: "1", content: "Nothing was done." },
];
const ask = (change: object = {}, who = me) => who.as("/ai", { method: "POST", body: JSON.stringify({ model: HAIKU, messages, tools: TOOLS, ...change }) });
const models = CONTROLS.flatMap((c) => (c.id === "ai_model" && c.kind === "choice" ? c.options.map((o) => String(o.value)) : []));

describe("a request from the app", () => {
  it.each(models)("reaches OpenRouter just as the app would have sent it itself: %s", async (model) => {
    let direct = "";
    const send = globalThis.fetch;
    vi.stubGlobal("localStorage", { getItem: () => "k" });
    vi.stubGlobal("fetch", async (_: string, init: RequestInit) => {
      direct = String(init.body);
      return Response.json({ choices: [{ message: {} }] });
    });
    await openRouterComplete({ model, messages, tools: TOOLS, signal: new AbortController().signal });
    vi.stubGlobal("fetch", send);

    const r = await ask({ model });
    expect(r.status).toBe(200);
    expect(((await r.json()) as { choices: unknown[] }).choices).toHaveLength(1);
    expect(s.standIns.asked).toEqual([JSON.parse(direct)]);
  });

  it("can't choose anything that costs more", async () => {
    await ask({ max_tokens: 100_000, models: ["other/model"], plugins: [{ id: "web" }], reasoning: { effort: "high" }, stream: true });
    expect(Object.keys(s.standIns.asked[0]).sort()).toEqual(["max_tokens", "messages", "model", "reasoning", "temperature", "tools"]);
    expect(s.standIns.asked[0]).toMatchObject({ max_tokens: 2500, reasoning: { effort: "none" } });
  });

  it.each<[string, object, number, string]>([
    ["another model", { model: "anthropic/claude-opus-5.6" }, 400, "model"],
    ["a model with web search", { model: `${HAIKU}:online` }, 400, "model"],
    ["a name every object has", { model: "constructor" }, 400, "model"],
    ["OpenRouter's own tools", { tools: [{ type: "openrouter:web_search" }] }, 400, "bad-request"],
    ["a picture", { messages: [{ role: "user", content: [{ type: "image_url", image_url: { url: "https://x.example" } }] }] }, 400, "bad-request"],
    ["no messages", { messages: "hello" }, 400, "bad-request"],
    ["a very long one", { messages: [{ role: "user", content: "a".repeat(120_000) }] }, 413, "too-big"],
  ])("is refused with %s", async (_, change, status, error) => {
    expect(await errorOf(await ask(change))).toEqual({ status, error });
    expect(s.standIns.asked).toEqual([]);
  });
});

describe("when OpenRouter can't answer", () => {
  afterEach(() => void (s.standIns.answer = () => ({ choices: [] })));

  it.each([[401, "ai-key"], [402, "ai-credit"], [429, "ai-busy"], [500, "ai-failed"]])("%i: says so without its words, which can quote the request", async (status, error) => {
    s.standIns.answer = () => ({ status, body: { error: { message: "key sk-or-123, you said: make it funky" } } });
    expect(await errorOf(await ask())).toEqual({ status: 502, error });
  });
});

it("nothing about a request ends up in the logs, also when it fails", async () => {
  s.harness.clearLogs();
  await ask({ messages: [{ role: "user", content: "SECRET-WORDS" }] });
  await ask({ messages: [{ role: "user", content: "SECRET-WORDS" }], model: "no" });
  s.standIns.answer = () => ({ status: 500, body: { error: "SECRET-WORDS" } });
  await ask({ messages: [{ role: "user", content: "SECRET-WORDS" }] });
  expect(JSON.stringify(s.harness.getLogs())).not.toContain("SECRET-WORDS");
});
