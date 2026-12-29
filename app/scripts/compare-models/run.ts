// Which AI model understands Kazoo's requests best, and how fast? Spends real money, so without
// --go it only says what it would do:
//   npm run compare-models                                    the plan and the estimated cost
//   OPENROUTER_API_KEY=… npm run compare-models -- --go       run it
// Options: --runs 5, --max 5 (dollars; it stops before going over), --model part-of-a-name
import { mkdir, writeFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import type { ChatMessage } from "../../src/core/ai/assistant";
import { fakeTalk } from "../../src/core/ai/fakeTalk";
import { SYSTEM_PROMPT, TOOLS } from "../../src/core/ai/tools";
import { settingValues } from "../../src/core/controls/tools";
import type { Call } from "../../src/core/controls/calls";
import { DEFAULT_SETTINGS } from "../../src/core/settings";
import { askOpenRouter, metered } from "../../src/services/openrouter";
import { BAR, judge, summarize, type Result } from "./score";
import { SENTENCES, STATE, type Sentence } from "./sentences";

/** Dollars per million tokens in and out on OpenRouter on December 29, 2026: for the estimate, and when a reply doesn't say its cost. */
const MODELS = [
  { id: "anthropic/claude-haiku-5.5", in: 0.1, out: 0.5 },
  { id: "deepseek/deepseek-v4.1-flash-1214", in: 0.105, out: 0.42 }, // its faster host; the cheapest asks a fifth of that
  { id: "moonshotai/kimi-k2.6", in: 0.57, out: 2.4 },
];
type Model = (typeof MODELS)[number];
/** Tokens in and out. */
interface Usage {
  in: number;
  out: number;
}
const LIMIT_MS = { asked: 10_000, writes: 20_000 };
/** The most one answer can hold (openrouter.ts), for the worst case. */
const MAX_OUT = 2500;

const { values: options } = parseArgs({ options: { go: { type: "boolean", default: false }, runs: { type: "string", default: "5" }, max: { type: "string", default: "5" }, model: { type: "string", default: "" } } });
const runs = Math.max(1, Math.round(Number(options.runs)) || 5);
const most = Math.min(Number(options.max) || 0, 5);
const models = MODELS.filter((m) => m.id.includes(options.model));

const system = `${SYSTEM_PROMPT}\nCurrent state: ${JSON.stringify({ ...STATE, settings: settingValues(DEFAULT_SETTINGS) })}`;
const tokensIn = Math.ceil((system.length + JSON.stringify(TOOLS).length) / 3.5);
const price = (m: Model, tokens: Usage) => (tokens.in * m.in + tokens.out * m.out) / 1e6;
const requests = SENTENCES.length * runs;
const estimate = (m: Model) => requests * price(m, { in: tokensIn, out: 150 });

console.log(`${SENTENCES.length} sentences × ${runs} runs × ${models.length} models = ${requests * models.length} requests, about ${tokensIn.toLocaleString("en")} tokens each.`);
for (const m of models) console.log(`  ${m.id}: about $${estimate(m).toFixed(2)}`);
console.log(`Together about $${models.reduce((sum, m) => sum + estimate(m), 0).toFixed(2)}. It stops before it has spent $${most}.`);

const key = process.env.OPENROUTER_API_KEY ?? "";
if (!options.go) {
  console.log("\nNothing was sent. To run it, set OPENROUTER_API_KEY and add: -- --go");
  process.exit(0);
}
if (!key) {
  console.error("\nSet OPENROUTER_API_KEY first.");
  process.exit(1);
}

let spent = 0;
/** What requests that are under way may still cost. */
let reserved = 0;

function callsIn(answer: ChatMessage): Call[] {
  try {
    const calls = (answer.tool_calls ?? []).map(({ function: f }) => ({ name: f.name, args: JSON.parse(f.arguments || "{}") as Call["args"] }));
    return fakeTalk().conversation.check(calls, "ai").ok ? calls : []; // what the app refuses doesn't happen
  } catch {
    return [];
  }
}

async function ask(model: Model, sentence: Sentence): Promise<Result> {
  const { say, want } = sentence;
  const writes = !!sentence.writes;
  let cost = price(model, { in: tokensIn, out: MAX_OUT });
  const worst = cost;
  reserved += worst;
  const started = performance.now();
  try {
    const complete = metered((request) => askOpenRouter(key, request), ({ cost: said, promptTokens, answerTokens }) => {
      if (said !== undefined) cost = said;
      else if (promptTokens !== undefined) cost = price(model, { in: promptTokens, out: answerTokens ?? MAX_OUT });
    });
    const answer = await complete({ model: model.id, messages: [{ role: "system", content: system }, { role: "user", content: say }], tools: TOOLS, signal: AbortSignal.timeout(writes ? LIMIT_MS.writes : LIMIT_MS.asked) });
    const ms = performance.now() - started;
    const calls = callsIn(answer);
    return { say, writes, ms, cost, verdict: judge(calls, want), did: calls.map((c) => `${c.name}(${JSON.stringify(c.args)})`).join("; ") || `“${answer.content?.trim() || JSON.stringify(answer.tool_calls)}”` };
  } catch (e) {
    const { name, message } = e as Error;
    if (/key was rejected|out of credit/.test(message)) throw e;
    if (name !== "TimeoutError") cost = 0; // refused, so not billed
    return { say, writes, ms: performance.now() - started, cost, verdict: want.split("|").some((w) => !w.trim()) ? "right" : "nothing", did: `error: ${message}` };
  } finally {
    reserved -= worst;
    spent += cost;
  }
}

const results = new Map<string, Result[]>(models.map((m) => [m.id, []]));
await Promise.all(
  models.map(async (m) => {
    const mine = results.get(m.id)!;
    for (let run = 0; run < runs; run++) {
      for (const sentence of SENTENCES) {
        if (spent + reserved + price(m, { in: tokensIn, out: MAX_OUT }) > most) return console.log(`${m.id}: stopped after ${mine.length} requests, to stay under $${most}.`);
        mine.push(await ask(m, sentence));
      }
      console.log(`${m.id}: run ${run + 1} of ${runs} done ($${spent.toFixed(2)} spent in all)`);
    }
  }),
);

const percent = (x: number) => `${(100 * x).toFixed(1)}%`;
const report = [
  `# Kazoo's AI models compared, ${new Date().toISOString().slice(0, 10)}`,
  "",
  `${SENTENCES.length} sentences, ${runs} runs. To pass: ${percent(BAR.right)} right, nothing wrong done, and 95% answered within ${BAR.slowestMs / 1000} s.`,
  "",
  "| Model | Requests | Right | Did something wrong | Typical time | 95% within | Cost | Passes |",
  "|---|---|---|---|---|---|---|---|",
  ...models.map((m) => {
    const s = summarize(results.get(m.id)!);
    return `| ${m.id} | ${s.runs} | ${percent(s.right)} | ${s.wrong} | ${(s.typicalMs / 1000).toFixed(2)} s | ${(s.slowestMs / 1000).toFixed(2)} s | $${s.cost.toFixed(3)} | ${s.passes ? "yes" : "no"} |`;
  }),
  ...models.flatMap((m) => ["", `## What ${m.id} missed`, "", ...results.get(m.id)!.filter((r) => r.verdict !== "right").map((r) => `- ${r.verdict}: “${r.say}” → ${r.did.replace(/\s+/g, " ").slice(0, 300)}`)]),
].join("\n");
await mkdir("logs", { recursive: true });
const file = `logs/compare-models-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-")}.md`;
await writeFile(file, report);
console.log(`\n${report}\n\nSaved as app/${file}`);
