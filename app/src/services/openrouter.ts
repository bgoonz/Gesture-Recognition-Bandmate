// OpenRouter chat completions with tool calling. The key is the user's own, typed into
// Settings and kept only in this browser.
import type { Complete } from "../core/ai/assistant";

const URL = "https://openrouter.ai/api/v1/chat/completions";
export const AI_KEY_STORAGE = "bandmate.openrouterKey"; // same key as the earlier test page

export const getAiKey = () => localStorage.getItem(AI_KEY_STORAGE) ?? "";
export const setAiKey = (key: string) => (key ? localStorage.setItem(AI_KEY_STORAGE, key) : localStorage.removeItem(AI_KEY_STORAGE));

export const openRouterComplete: Complete = async ({ model, messages, tools, signal }) => {
  const res = await fetch(URL, {
    method: "POST",
    signal,
    headers: { Authorization: `Bearer ${getAiKey()}`, "Content-Type": "application/json", "X-Title": "Bandmate" },
    body: JSON.stringify({ model, messages, tools, max_tokens: 2500, temperature: 0.2 }),
  });
  if (!res.ok) {
    const body = await res.text();
    throw new Error(
      res.status === 401 ? "the OpenRouter key was rejected" : res.status === 402 ? "the OpenRouter account is out of credit" : `OpenRouter error ${res.status}: ${body.slice(0, 160)}`,
    );
  }
  const data = await res.json();
  const msg = data.choices?.[0]?.message;
  if (!msg) throw new Error("empty reply");
  return msg;
};
