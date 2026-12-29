import { afterEach, expect, it, vi } from "vitest";
import { askOpenRouter, metered, type AiUse } from "./openrouter";

afterEach(() => vi.unstubAllGlobals());

/** What is sent for a model. No request leaves the test. */
async function sent(model: string) {
  let body = "";
  vi.stubGlobal("localStorage", { getItem: () => "test-key" });
  vi.stubGlobal("fetch", async (_: string, init: RequestInit) => {
    body = String(init.body);
    return new Response(JSON.stringify({ choices: [{ message: { role: "assistant", content: "Hm?" } }] }));
  });
  await metered((r) => askOpenRouter("k", r), () => {})({ model, messages: [], tools: [], signal: new AbortController().signal });
  return JSON.parse(body) as { reasoning: { effort: string } };
}

it("doesn't let the usual model think first", async () => expect((await sent("anthropic/claude-haiku-5.5")).reasoning).toEqual({ effort: "none" }));
it("asks for the least thinking from a model that always thinks", async () => expect((await sent("anthropic/claude-sonnet-5.5")).reasoning).toEqual({ effort: "low" }));

it("tells what a call cost, and that a failed one's cost is unknown", async () => {
  const used: AiUse[] = [];
  const answer = (status: number) => new Response(JSON.stringify({ choices: [{ message: { role: "assistant", content: "Hm?" } }], usage: { cost: 0.0021, prompt_tokens: 900, completion_tokens: 40 } }), { status });
  vi.stubGlobal("localStorage", { getItem: () => "test-key" });
  const ask = () => metered((r) => askOpenRouter("k", r), (u) => used.push(u))({ model: "m", messages: [], tools: [], signal: new AbortController().signal });
  vi.stubGlobal("fetch", async () => answer(200));
  await ask();
  vi.stubGlobal("fetch", async () => answer(500));
  await expect(ask()).rejects.toThrow(/500/);
  expect(used).toMatchObject([{ model: "m", cost: 0.0021, promptTokens: 900, answerTokens: 40 }, { model: "m" }]);
  expect(used[1].cost).toBeUndefined();
});
