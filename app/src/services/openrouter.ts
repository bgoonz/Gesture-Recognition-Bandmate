// OpenRouter chat completions with tool calling. The key is the user's own, typed into
// Settings and kept only in this browser.
import type { ChatMessage, Complete } from "../core/ai/assistant";

const URL = "https://openrouter.ai/api/v1/chat/completions";
export const AI_KEY_STORAGE = "bandmate.openrouterKey"; // same key as the earlier test page

export const getAiKey = () => localStorage.getItem(AI_KEY_STORAGE) ?? "";
export const setAiKey = (key: string) => (key ? localStorage.setItem(AI_KEY_STORAGE, key) : localStorage.removeItem(AI_KEY_STORAGE));

/** Thinking first would take longer than a player can wait. Models that can't switch it off get the least of it. */
const EFFORT: Record<string, "none" | "low"> = { "anthropic/claude-haiku-5.5": "none", "deepseek/deepseek-v4.1-flash-1214": "none", "moonshotai/kimi-k2.6": "none" };

/** What one call used, as OpenRouter reports it with every answer. Without a cost, the call failed or was cut off. */
export interface AiUse {
  model: string;
  ms: number;
  /** US dollars. */
  cost?: number;
  promptTokens?: number;
  answerTokens?: number;
}

/** The body of OpenRouter's answer, whoever asked it. */
export interface Answer {
  choices?: { message?: ChatMessage }[];
  usage?: { cost?: number; prompt_tokens?: number; completion_tokens?: number };
}
type Request = Parameters<Complete>[0];

/** Asks the AI with `ask`, telling `onUse` what each call cost. */
export const metered = (ask: (request: Request) => Promise<Answer>, onUse: (use: AiUse) => void): Complete => async (request) => {
  const t0 = performance.now();
  let use: Partial<AiUse> = {};
  try {
    const { choices, usage } = await ask(request);
    use = { cost: usage?.cost, promptTokens: usage?.prompt_tokens, answerTokens: usage?.completion_tokens };
    const message = choices?.[0]?.message;
    if (!message) throw new Error("empty reply");
    return message;
  } finally {
    onUse({ model: request.model, ms: performance.now() - t0, ...use });
  }
};

export async function askOpenRouter(key: string, { model, messages, tools, signal }: Request): Promise<Answer> {
  const res = await fetch(URL, {
    method: "POST",
    signal,
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json", "X-Title": "Bandmate" },
    body: JSON.stringify({ model, messages, tools, max_tokens: 2500, temperature: 0.2, reasoning: { effort: EFFORT[model] ?? "low" } }),
  });
  if (!res.ok) {
    const body = await res.text();
    throw new Error(
      res.status === 401 ? "the OpenRouter key was rejected" : res.status === 402 ? "the OpenRouter account is out of credit" : `OpenRouter error ${res.status}: ${body.slice(0, 160)}`,
    );
  }
  return (await res.json()) as Answer;
}
