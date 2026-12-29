// Kazoo's requests to the AI, made with the server's key. The app sends the conversation and its tools;
// everything that decides what a request can cost is set here.
import type { Env } from "./env";
import { isObject, Refused } from "./http";

/** The models in the app's settings, and how much each may think first (app/src/services/openrouter.ts). */
const MODELS: Record<string, "none" | "low"> = {
  "anthropic/claude-haiku-5.5": "none",
  "anthropic/claude-sonnet-5.5": "low",
};
/** A request is about 30 KB: the tools, and the state of the app. */
export const MAX_REQUEST_BYTES = 120_000;
const MAX_MESSAGES = 60;
const MAX_TOOLS = 100;
const MAX_ANSWER_TOKENS = 2500;
/** The app gives up after 12 seconds. */
const LIMIT_MS = 15_000;

const bad = (): never => {
  throw new Refused(400, "bad-request");
};
const text = (value: unknown) => (typeof value === "string" ? value : bad());
const list = (value: unknown, max: number) => (Array.isArray(value) && value.length <= max ? value : bad());
const object = (value: unknown) => (isObject(value) ? value : bad());

/** Text only: pictures, files and the like cost more. */
function message(raw: unknown) {
  const { role, content, tool_call_id, tool_calls } = object(raw);
  if (!["system", "user", "assistant", "tool"].includes(text(role))) bad();
  return {
    role,
    content: content === null || content === undefined ? null : text(content),
    ...(tool_call_id !== undefined && { tool_call_id: text(tool_call_id) }),
    ...(tool_calls !== undefined && {
      tool_calls: list(tool_calls, MAX_TOOLS).map((call) => {
        const { id, function: f } = object(call);
        const { name, arguments: args } = object(f);
        return { id: text(id), type: "function", function: { name: text(name), arguments: text(args) } };
      }),
    }),
  };
}

/** Only functions the app carries out itself. OpenRouter's own tools, such as web search, cost extra. */
function tool(raw: unknown) {
  const { type, function: f } = object(raw);
  if (type !== "function") bad();
  const { name, description, parameters } = object(f);
  return { type, function: { name: text(name), description: text(description), parameters: object(parameters) } };
}

/** What goes to OpenRouter for a request from the app. Built anew, so nothing else gets through. */
export function openRouterRequest(raw: Record<string, unknown>) {
  const model = text(raw.model);
  if (!Object.hasOwn(MODELS, model)) throw new Refused(400, "model");
  return {
    model,
    messages: list(raw.messages, MAX_MESSAGES).map(message),
    tools: list(raw.tools, MAX_TOOLS).map(tool),
    max_tokens: MAX_ANSWER_TOKENS,
    temperature: 0.2,
    reasoning: { effort: MODELS[model] },
  };
}

export async function askOpenRouter(env: Env, body: ReturnType<typeof openRouterRequest>, cancelled: AbortSignal): Promise<Response> {
  let answer: Response;
  try {
    answer = await fetch(`${env.OPENROUTER_URL ?? "https://openrouter.ai"}/api/v1/chat/completions`, {
      method: "POST",
      signal: AbortSignal.any([cancelled, AbortSignal.timeout(LIMIT_MS)]),
      headers: { Authorization: `Bearer ${env.OPENROUTER_API_KEY}`, "Content-Type": "application/json", "X-Title": "Bandmate" },
      body: JSON.stringify(body),
    });
  } catch {
    throw new Refused(504, "ai-unreachable");
  }
  if (answer.ok) return new Response(answer.body, { headers: { "Content-Type": "application/json" } });
  // OpenRouter's own words can quote the request or name the key, so they stay here.
  await answer.body?.cancel();
  if (answer.status === 401 || answer.status === 403) throw new Refused(502, "ai-key");
  if (answer.status === 402) throw new Refused(502, "ai-credit");
  throw new Refused(502, answer.status === 429 ? "ai-busy" : "ai-failed");
}
