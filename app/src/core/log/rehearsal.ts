// A rehearsal written down, to see afterwards what happened and to tune signs from real use:
// every sign that fired, what Kazoo heard and did, what the AI cost, and what went wrong.
// It never leaves the computer unless the player saves it to a file.
import { WAKE_WORD } from "../ai/wake";
import { distance } from "../ai/repair";

export type RehearsalKind =
  /** A sign, move or modifier was recognized; what was played, by a sign, a key or a button. */
  | "sign" | "played"
  /** Kazoo: words with its name in them, a request, an action, its answer, one AI call. */
  | "heard" | "asked" | "did" | "answer" | "ai"
  /** Talk that wasn't for Kazoo: only how many words. */
  | "talk"
  | "problem" | "health" | "note";

export interface RehearsalEntry {
  /** Date.now() */
  at: number;
  kind: RehearsalKind;
  text: string;
  /** Numbers that go with it, such as a sign's distance and limit. */
  data?: Record<string, number>;
}

/** Entries are saved in pieces of this many, so a long evening isn't rewritten each time. */
export const CHUNK = 200;

export class RehearsalLog {
  private chunk: RehearsalEntry[] = [];
  private index = 0;
  private dirty = false;

  constructor(private readonly o: { save: (index: number, entries: RehearsalEntry[]) => void; now: () => number }) {}

  add(kind: RehearsalKind, text: string, data?: Record<string, number>) {
    this.chunk.push({ at: this.o.now(), kind, text, ...(data && { data }) });
    this.dirty = true;
    if (this.chunk.length < CHUNK) return;
    this.flush();
    this.chunk = [];
    this.index++;
  }

  /** Save what is new. */
  flush() {
    if (!this.dirty) return;
    this.dirty = false;
    this.o.save(this.index, [...this.chunk]);
  }
}

/** What to write down of overheard speech: the words when Kazoo's name may be in them, else only how many. */
export function overheard(text: string): { kind: "heard" | "talk"; text: string } {
  const words = text.toLowerCase().match(/[\p{L}\p{N}']+/gu) ?? [];
  const named = WAKE_WORD.test(text) || words.some((w) => w.length > 3 && distance(w, "kazoo") <= 2);
  return named ? { kind: "heard", text } : { kind: "talk", text: `${words.length} word${words.length === 1 ? "" : "s"} not for Kazoo` };
}

export interface RehearsalSummary {
  minutes: number;
  /** Per sign: how often it fired, and how near its limit it typically was (1 = only just recognized). */
  signs: { name: string; times: number; closeness: number | null }[];
  requests: number;
  problems: number;
  /** `cost` in US dollars; `unknown`: calls that were cut off, so what they cost was never reported. */
  ai: { calls: number; cost: number; unknown: number };
}

export function summarize(entries: readonly RehearsalEntry[]): RehearsalSummary {
  const of = (kind: RehearsalKind) => entries.filter((e) => e.kind === kind);
  const signs = new Map<string, number[]>();
  for (const { text, data } of of("sign")) {
    const near = signs.get(text) ?? [];
    near.push(data?.limit ? data.distance / data.limit : NaN);
    signs.set(text, near);
  }
  const middle = (v: number[]) => (v.length ? v.sort((a, b) => a - b)[Math.floor(v.length / 2)] : null);
  const ai = of("ai");
  return {
    minutes: entries.length ? (entries[entries.length - 1].at - entries[0].at) / 60_000 : 0,
    signs: [...signs].map(([name, near]) => ({ name, times: near.length, closeness: middle(near.filter((x) => !Number.isNaN(x))) })).sort((a, b) => b.times - a.times),
    requests: of("asked").length,
    problems: of("problem").length,
    ai: { calls: ai.length, cost: ai.reduce((n, e) => n + (e.data?.cost ?? 0), 0), unknown: ai.filter((e) => e.data?.cost === undefined).length },
  };
}

export const dollars = (n: number) => (n === 0 ? "$0" : n < 0.01 ? "under 1¢" : `$${n.toFixed(2)}`);

/** The rehearsal as a page of text: a summary, then one line per entry. */
export function rehearsalText(entries: readonly RehearsalEntry[]): string {
  const s = summarize(entries);
  const two = (n: number) => String(n).padStart(2, "0");
  const clock = (at: number) => ((d) => `${two(d.getHours())}:${two(d.getMinutes())}:${two(d.getSeconds())}`)(new Date(at));
  const numbers = (data?: Record<string, number>) => (data ? `  (${Object.entries(data).map(([k, v]) => `${k} ${+v.toPrecision(3)}`).join(", ")})` : "");
  return [
    `Rehearsal, ${entries.length ? new Date(entries[0].at).toString().slice(0, 21) : "empty"}, ${Math.round(s.minutes)} minutes`,
    `AI: ${s.ai.calls} calls, $${s.ai.cost.toFixed(4)}${s.ai.unknown ? `, plus ${s.ai.unknown} whose cost wasn't reported` : ""}`,
    `Requests to Kazoo: ${s.requests}. Problems: ${s.problems}.`,
    ...s.signs.map((x) => `${x.name}: ${x.times} times${x.closeness === null ? "" : `, typically at ${Math.round(x.closeness * 100)}% of its limit`}`),
    "",
    ...entries.map((e) => `${clock(e.at)}  ${e.kind.padEnd(7)} ${e.text.replace(/\s+/g, " ")}${numbers(e.data)}`),
    "",
  ].join("\n");
}
