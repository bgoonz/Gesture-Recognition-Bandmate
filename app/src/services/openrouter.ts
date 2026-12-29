// OpenRouter chat completions with tool calling. The key is the user's own, typed into
// Settings and kept only in this browser.
import type { Complete } from "../core/ai/assistant";

const URL = "https://openrouter.ai/api/v1/chat/completions";
export const AI_KEY_STORAGE = "bandmate.openrouterKey"; // same key as the earlier test page

export const getAiKey = () => localStorage.getItem(AI_KEY_STORAGE) ?? "";
export const setAiKey = (key: string) => (key ? localStorage.setItem(AI_KEY_STORAGE, key) : localStorage.removeItem(AI_KEY_STORAGE));

/** Thinking first would take longer than a player can wait. Models that can't switch it off get the least of it. */
const EFFORT: Record<string, "none" | "low"> = { "anthropic/claude-haiku-5.5": "none", "deepseek/deepseek-v4.1-flash-1214": "none", "moonshotai/kimi-k2.6": "none" };

/** Tokens in and out, and the dollars OpenRouter says it cost. */
export interface Usage {
  in: number;
  out: number;
  cost?: number;
}

export const openRouter = (key: () => string, onUsage?: (u: Usage) => void): Complete => async ({ model, messages, tools, signal }) => {
  const res = await fetch(URL, {
    method: "POST",
    signal,
    headers: { Authorization: `Bearer ${key()}`, "Content-Type": "application/json", "X-Title": "Bandmate" },
    body: JSON.stringify({ model, messages, tools, max_tokens: 2500, temperature: 0.2, reasoning: { effort: EFFORT[model] ?? "low" } }),
  });
  if (!res.ok) {
    const body = await res.text();
    throw new Error(
      res.status === 401 ? "the OpenRouter key was rejected" : res.status === 402 ? "the OpenRouter account is out of credit" : `OpenRouter error ${res.status}: ${body.slice(0, 160)}`,
    );
  }
  const data = await res.json();
  if (data.usage) onUsage?.({ in: data.usage.prompt_tokens, out: data.usage.completion_tokens, cost: data.usage.cost });
  const msg = data.choices?.[0]?.message;
  if (!msg) throw new Error("empty reply");
  return msg;
};

/** For the app: with the key from Settings. */
export const openRouterComplete = openRouter(getAiKey);
