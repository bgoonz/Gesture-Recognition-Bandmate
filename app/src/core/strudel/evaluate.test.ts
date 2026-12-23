import { describe, expect, it } from "vitest";
import { TOOLS } from "../ai/tools";
import { parsePart } from "../rhythm/part";
import { evaluate, eventsAt } from "./evaluate";

const starts = (code: string, bar = 0) => Array.from({ length: 16 }, (_, s) => eventsAt(evaluate(code), bar, s, 16).map(() => s)).flat();

describe("Strudel without JavaScript", () => {
  it("runs patterns, functions of patterns and signals", () => {
    expect(starts('s("bd(3,8)")')).toEqual([0, 6, 12]);
    expect(starts('$: stack(s("bd"), s("~ sd").every(2, x => x.fast(2)));', 1)).toEqual([0, 8]);
    expect(starts('s("bd sd").every(1, rev)')).toEqual([0, 8]);
    expect(eventsAt(evaluate('s("hh*4").velocity(sine.range(.5, 1)).gain(.5)'), 0, 0, 16)[0].velocity).toBe(38);
  });

  it.each([
    'fetch("https://example.com")',
    "localStorage",
    's("bd").constructor("return 1")',
    's("bd")["fast"](2)',
    's("bd"); alert(1)',
    's("bd").every(2, x => { return x })',
    "stack.constructor",
    's("bd").fast(100000)',
    's("bd*5000")',
    's("bd',
    "x => x",
  ])("refuses %s", (code) => expect(() => evaluate(code)).toThrow());
});

it("the examples the AI is shown can be played", () => {
  const { description } = TOOLS.find((x) => x.function.name === "play_part")!.function;
  const [, drums, bass] = /funky drums (.+); sparse funk bass (.+)\.$/.exec(description)!;
  const ctx = { id: "x", meter: "4/4" as const, request: "" };
  expect(() => parsePart({ kind: "drums", code: drums }, ctx)).not.toThrow();
  expect(() => parsePart({ kind: "bass", code: bass }, ctx)).not.toThrow();
});
