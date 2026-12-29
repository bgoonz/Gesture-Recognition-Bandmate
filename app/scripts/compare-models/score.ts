// Judges a model's answers, and adds them up. No network, so it is tested.
import type { Call } from "../../src/core/controls/calls";

/** right: exactly what was asked; nothing: it did nothing where it should have; wrong: it did something else. */
export type Verdict = "right" | "nothing" | "wrong";

export interface Result {
  say: string;
  verdict: Verdict;
  ms: number;
  writes: boolean;
  cost: number;
  /** What it did, for the report. */
  did: string;
}

/** These only say something. */
const ONLY_TELLS = new Set(["status", "help", "sign_modifiers"]);

const plain = (v: unknown) => String(v).toLowerCase().replace(/^the /, "").trim();

function fits(call: Call, want: string): boolean {
  const [name, ...conditions] = want.trim().split(/ (?=\w+[=<>])/); // a value may contain spaces
  return call.name === name && conditions.every((c) => {
    const [, key, how, value] = c.match(/^(\w+)([=<>])(.+)$/)!;
    const given = call.args[key];
    if (how === "=") return plain(given) === plain(value);
    return typeof given === "number" && (how === ">" ? given > Number(value) : given < Number(value));
  });
}

/** `calls` in any order, but no more and no fewer than wanted. */
function exactly(calls: readonly Call[], want: string): boolean {
  const wanted = want.split(";").map((w) => w.trim()).filter(Boolean);
  const left = [...calls];
  return wanted.length === calls.length && wanted.every((w) => {
    const i = left.findIndex((c) => fits(c, w));
    if (i >= 0) left.splice(i, 1);
    return i >= 0;
  });
}

/** `calls`: what would really happen; none when the app refuses them. */
export function judge(calls: readonly Call[], want: string): Verdict {
  if (want.split("|").some((w) => exactly(calls, w))) return "right";
  return calls.every((c) => ONLY_TELLS.has(c.name)) ? "nothing" : "wrong";
}

export const BAR = { right: 0.95, wrong: 0, slowestMs: 1500 };

export interface Summary {
  runs: number;
  right: number;
  wrong: number;
  /** Half of the requests, and 95% of them, are answered within this time; music to write not counted. */
  typicalMs: number;
  slowestMs: number;
  cost: number;
  passes: boolean;
}

const within = (sorted: readonly number[], share: number) => sorted[Math.max(0, Math.ceil(sorted.length * share) - 1)] ?? 0;

export function summarize(results: readonly Result[]): Summary {
  const count = (v: Verdict) => results.filter((r) => r.verdict === v).length;
  const times = results.filter((r) => !r.writes).map((r) => r.ms).sort((a, b) => a - b);
  const right = results.length ? count("right") / results.length : 0;
  const slowestMs = within(times, 0.95);
  return { runs: results.length, right, wrong: count("wrong"), typicalMs: within(times, 0.5), slowestMs, cost: results.reduce((sum, r) => sum + r.cost, 0), passes: right >= BAR.right && count("wrong") <= BAR.wrong && slowestMs <= BAR.slowestMs };
}
