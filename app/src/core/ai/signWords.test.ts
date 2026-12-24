import { describe, expect, it } from "vitest";
import { findSign, renameSign } from "../signs/names";
import type { Sign } from "../signs/types";
import { localRoute } from "./router";

const sign = (id: string, name: string): Sign => ({ id, name, intent: { type: "NONE" }, variants: [] });
const signs = [sign("rest", "Just playing"), sign("a", "Sign 1"), sign("b", "Sign 2"), sign("c", "Position one")];
const route = (t: string) => localRoute(t, signs);

describe("sign names", () => {
  it("finds a sign however its number is heard", () => {
    for (const x of ["sign one", "Sign 1", "one", "the sign one"]) expect(findSign(signs, x)?.id).toBe("a");
    for (const x of ["sign to", "sign too", "two"]) expect(findSign(signs, x)?.id).toBe("b");
    expect(findSign(signs, "position 1")?.id).toBe("c");
    expect(findSign(signs, "just playing")).toBeUndefined();
  });
  it("keeps the old name working after a rename, and refuses a name in use", () => {
    const after = renameSign(signs, "a", "Fist");
    expect(findSign(after, "fist")?.id).toBe("a");
    expect(findSign(after, "sign one")?.id).toBe("a");
    expect(() => renameSign(signs, "a", "position 1")).toThrow("already called Position one");
  });
  it("takes a name of only symbols, and the built-in signs too", () => {
    const after = renameSign(renameSign(signs, "a", "🤘"), "rest", "Drumming");
    expect(after.map((s) => s.name)).toEqual(["Drumming", "🤘", "Sign 2", "Position one"]);
    expect(after[0].id).toBe("rest");
    expect(() => renameSign(after, "b", "🤘")).toThrow("already called");
    expect(() => renameSign(after, "b", " ")).toThrow();
  });
});

describe("talking about signs", () => {
  it("renames", () => {
    for (const x of ["rename sign one to fist", "sign one is called fist", "one is called fist", "call sign one fist", "can you change the name of sign one to fist"]) {
      const c = route(x)!;
      expect(c[0].name).toBe("rename_sign");
      expect(findSign(signs, String(c[0].args.sign))?.id).toBe("a");
      expect(c[0].args.name).toBe("fist");
    }
  });
  it.each([
    ["put that on sign two", { sign: "sign two", action: "last_change" }],
    ["associate the congas with position one", { sign: "position one", action: "rhythm", pattern: "congas" }],
    ["associate position one with the congas", { sign: "position one", action: "rhythm", pattern: "congas" }],
    ["position one should turn on and off the rhythm", { sign: "position one", action: "rhythm" }],
    ["position one turns the shaker on and off", { sign: "position one", action: "rhythm", pattern: "shaker" }],
    ["make sign two play the four chord", { sign: "sign two", action: "chord", degree: 4 }],
    ["sign two is the five chord", { sign: "sign two", action: "chord", degree: 5 }],
    ["put a two five one on sign one", { sign: "sign one", action: "progression", chords: [2, 5, 1].map((degree) => ({ degree, bars: 1 })) }],
    ["change sign one to drone", { sign: "sign one", action: "drone" }],
    ["sign two mutes the bass", { sign: "sign two", action: "layer", layer: "bass" }],
    ["put the drums on sign two", { sign: "sign two", action: "layer", layer: "drums" }],
    ["sign one goes to the chorus", { sign: "sign one", action: "section", section: "chorus" }],
    ["put that on the sign I'm showing", { sign: "this sign", action: "last_change" }],
    ["make this sign play the shaker", { sign: "this sign", action: "rhythm", pattern: "shaker" }],
    ["sign nine should play the congas", { sign: "sign nine", action: "rhythm", pattern: "congas" }],
  ])("%s", (text, args) => expect(route(text)).toEqual([{ name: "assign_sign", args }]));
  it("doesn't swallow ordinary commands", () => {
    expect(route("go to the four chord")).toEqual([{ name: "set_chord", args: { degree: 4 } }]);
    expect(route("bring in the congas")).toEqual([{ name: "rhythm", args: { pattern: "congas", on: true } }]);
    expect(route("switch to 3/4")).toEqual([{ name: "set_meter", args: { meter: "3/4" } }]);
    expect(route("put a chord progression on top")).toEqual([{ name: "play_progression", args: {} }]);
  });
});
