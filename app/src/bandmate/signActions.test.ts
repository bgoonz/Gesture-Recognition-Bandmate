import { describe, expect, it } from "vitest";
import { changesFor, describeChange } from "../core/signs/modifiers";
import { STOP_ID, type Sign } from "../core/signs/types";
import type { Call } from "../core/controls/calls";
import type { Bandmate } from "./Bandmate";
import { runSignAction, signProblem } from "./signActions";

const CHORD = { type: "SET_CHORD", degree: 0 } as const;

/** Only what the sign actions use. */
function fakeBandmate() {
  const did: unknown[] = [];
  const signs = [
    { id: "s1", name: "Sign 1", intent: CHORD, variants: [], modifiers: [{ id: "m1", change: changesFor(CHORD)[0], shared: false }] },
    { id: "s2", name: "Sign 2", intent: { type: "NONE" }, variants: [] },
    { id: STOP_ID, name: "Stop", intent: { type: "PAUSE" }, variants: [] },
  ] as unknown as Sign[];
  const app = {
    settings: { mode: "major" },
    signs,
    lastAdded: null,
    player: { list: () => [] },
    progression: { current: null },
    vocabularies: () => [{ id: "a", name: "Main" }, { id: "b", name: "Jazz" }],
    useVocabulary: (id: string) => did.push(["use", id]),
    updateSign: (id: string, patch: object) => did.push([id, patch]),
    updateModifier: (id: string, modifier: string, patch: object) => did.push([id, modifier, patch]),
  } as unknown as Bandmate;
  return {
    did,
    run: (name: string, args: Record<string, unknown>) => runSignAction(app, name, args),
    problem: (name: string, args: Record<string, unknown>, earlier: Call[] = []) => signProblem(app, name, args, earlier),
  };
}

it("the Stop sign can't be given another action, and Kazoo says so", () => {
  const { did, run, problem } = fakeBandmate();
  const args = { sign: "stop", action: "rhythm", pattern: "congas" };
  expect(problem("assign_sign", args)).toMatch(/always pauses/);
  expect(() => run("assign_sign", args)).toThrow(/always pauses/);
  expect(did).toEqual([]);
});

describe("sign actions", () => {
  it("change what a sign does", () => {
    const { did, run } = fakeBandmate();
    expect(run("assign_sign", { sign: "sign 1", action: "rhythm", pattern: "congas" })).toMatch(/^Sign 1: .*congas.*\(was .*\)$/i);
    expect(did).toEqual([["s1", { intent: { type: "RHYTHM_TOGGLE", pattern: "congas" } }]]);
  });

  it("say what is missing without changing anything", () => {
    const { did, problem } = fakeBandmate();
    expect(problem("assign_sign", { sign: "sign 9", action: "drone" })).toMatch(/no sign called/);
    expect(problem("assign_sign", { sign: "sign 1", action: "chord" })).toMatch(/which chord/);
    expect(problem("assign_sign", { sign: "sign 1", action: "last_change" })).toMatch(/haven't added anything/);
    expect(problem("use_vocabulary", { name: "metal" })).toBe("no sign set called metal; you have Main, Jazz");
    expect(did).toEqual([]);
  });

  it("wait for an earlier part of the same request, if it supplies what they need", () => {
    const { problem } = fakeBandmate();
    const last = { sign: "sign 1", action: "last_change" };
    expect(problem("assign_sign", last, [{ name: "drone", args: { on: true } }])).toBeNull();
    expect(problem("assign_sign", last, [{ name: "set_knob", args: { knob: "Intensity", change: 25 } }])).toMatch(/haven't added anything/);
    const rhythm = { sign: "sign 1", action: "rhythm" };
    expect(problem("assign_sign", rhythm, [{ name: "rhythm", args: { pattern: "congas", on: true } }])).toBeNull();
    expect(problem("assign_sign", rhythm, [{ name: "rhythm", args: { pattern: "all", on: true } }])).toMatch(/which rhythm/);
  });

  it("switch the sign set", () => {
    const { did, run } = fakeBandmate();
    expect(run("use_vocabulary", { name: "jazz" })).toBe("using the Jazz signs");
    expect(did).toEqual([["use", "b"]]);
  });

  it.each(changesFor(CHORD).map((change) => [describeChange(change), change] as const))("change a recorded modifier to “%s”", (words, change) => {
    const { did, run } = fakeBandmate();
    run("change_modifier", { sign: "sign 1", change: words });
    expect(did).toMatchObject([["s1", "m1", { change }]]);
  });

  it("don't make modifiers, or guess what they should do", () => {
    const { problem } = fakeBandmate();
    expect(problem("change_modifier", { sign: "sign 2", change: "minor" })).toMatch(/no modifier yet/);
    expect(problem("change_modifier", { sign: "sign 1", change: "purple" })).toMatch(/can be/);
  });
});
