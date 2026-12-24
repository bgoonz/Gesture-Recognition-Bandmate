import { afterEach, expect, it, vi } from "vitest";
import { openRouterComplete } from "./openrouter";

afterEach(() => vi.unstubAllGlobals());

/** What is sent for a model. No request leaves the test. */
async function sent(model: string) {
  let body = "";
  vi.stubGlobal("localStorage", { getItem: () => "test-key" });
  vi.stubGlobal("fetch", async (_: string, init: RequestInit) => {
    body = String(init.body);
    return new Response(JSON.stringify({ choices: [{ message: { role: "assistant", content: "Hm?" } }] }));
  });
  await openRouterComplete({ model, messages: [], tools: [], signal: new AbortController().signal });
  return JSON.parse(body) as { reasoning: { effort: string } };
}

it("doesn't let the usual model think first", async () => expect((await sent("anthropic/claude-haiku-5.5")).reasoning).toEqual({ effort: "none" }));
it("asks for the least thinking from a model that always thinks", async () => expect((await sent("anthropic/claude-sonnet-5.5")).reasoning).toEqual({ effort: "low" }));
