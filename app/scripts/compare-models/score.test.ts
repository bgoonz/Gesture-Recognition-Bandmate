import { describe, expect, it } from "vitest";
import { fakeTalk } from "../../src/core/ai/fakeTalk";
import { findAction } from "../../src/core/controls/actions";
import { unfinished } from "../../src/core/ai/unfinished";
import { judge, summarize, type Result } from "./score";
import { SENTENCES } from "./sentences";

const call = (name: string, args = {}) => ({ name, args });

describe("the sentences", () => {
  it("are about sixty, each once", () => {
    expect(SENTENCES.length).toBeGreaterThanOrEqual(58);
    expect(new Set(SENTENCES.map((s) => s.say)).size).toBe(SENTENCES.length);
  });

  it.each(SENTENCES)("is left to the AI: $say", ({ say }) => {
    expect(unfinished(say) ? "AI" : fakeTalk().say(say)).toBe("AI");
  });

  it.each(SENTENCES.filter((s) => s.want))("wants things that exist: $say", ({ want }) => {
    for (const w of want.split(/[|;]/)) {
      const [name, ...conditions] = w.trim().split(/ (?=\w+[=<>])/);
      const { properties } = findAction(name)!.args as { properties: object };
      expect(Object.keys(properties)).toEqual(expect.arrayContaining(conditions.map((c) => c.match(/^\w+/)![0])));
    }
  });
});

describe("judging an answer", () => {
  const want = "set_key tonic=G; drone on=true | drone on=true; set_knob knob=Space change>0";
  it.each([
    [[call("drone", { on: true }), call("set_key", { tonic: "G" })], want, "right"],
    [[call("drone", { on: true }), call("set_knob", { knob: "space", change: 30 })], want, "right"],
    [[call("drone", { on: true })], want, "wrong"],
    [[call("drone", { on: true }), call("set_key", { tonic: "G" }), call("stop_all")], want, "wrong"],
    [[call("drone", { on: true }), call("set_knob", { knob: "Space", change: -30 })], want, "wrong"],
    [[], want, "nothing"],
    [[call("status")], want, "nothing"],
    [[], "", "right"],
    [[call("stop_all")], "", "wrong"],
    [[call("save_section", { name: "The Big Ending" })], "save_section name=big ending", "right"],
  ] as const)("%j for “%s”: %s", (calls, wanted, verdict) => expect(judge(calls, wanted)).toBe(verdict));
});

describe("adding up", () => {
  const many = (n: number, r: Partial<Result>): Result[] => Array.from({ length: n }, () => ({ say: "", verdict: "right", ms: 500, writes: false, cost: 0.001, did: "", ...r }));
  it("passes a model that is right, harmless and fast", () => {
    expect(summarize([...many(96, {}), ...many(4, { verdict: "nothing", ms: 4000 })])).toMatchObject({ runs: 100, right: 0.96, wrong: 0, typicalMs: 500, slowestMs: 500, passes: true });
  });
  it("fails one that does a wrong thing once, misses more, or is slow", () => {
    expect(summarize([...many(99, {}), ...many(1, { verdict: "wrong" })]).passes).toBe(false);
    expect(summarize([...many(94, {}), ...many(6, { verdict: "nothing" })]).passes).toBe(false);
    expect(summarize([...many(94, {}), ...many(6, { ms: 2000 })]).passes).toBe(false);
  });
  it("doesn't count the time to write music", () => expect(summarize([...many(50, {}), ...many(50, { ms: 8000, writes: true })]).slowestMs).toBe(500));
});
