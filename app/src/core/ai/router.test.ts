import { describe, expect, it } from "vitest";
import { localRoute } from "./router";

describe("localRoute (what speech recognition actually types)", () => {
  it("hears congas misheard as Congo or Congress", () => {
    expect(localRoute("bring in the Congress")).toEqual([{ name: "rhythm", args: { pattern: "congas", on: true } }]);
    expect(localRoute("stop the Congo")).toEqual([{ name: "rhythm", args: { pattern: "congas", on: false } }]);
  });

  it("finds a nudge inside a short sentence", () => {
    expect(localRoute("a bit louder please")).toEqual([{ name: "set_knob", args: { knob: "Intensity", change: 25 } }]);
    expect(localRoute("more space")).toEqual([{ name: "set_knob", args: { knob: "Space", change: 25 } }]);
  });

  it("chords, stop, and leaves the rest to the AI", () => {
    expect(localRoute("go to the five chord")).toEqual([{ name: "set_chord", args: { degree: 5 } }]);
    expect(localRoute("stop")).toEqual([{ name: "stop_all", args: {} }]);
    expect(localRoute("make tilt control space")).toBeNull();
  });
});

describe("time signatures", () => {
  it("congas in 6/8, however it's written", () => {
    const both = [{ name: "set_meter", args: { meter: "6/8" } }, { name: "rhythm", args: { pattern: "congas", on: true } }];
    expect(localRoute("can you play the congas in 6/8")).toEqual(both);
    expect(localRoute("congas in six eight")).toEqual(both);
  });

  it("a meter on its own", () => {
    expect(localRoute("switch to 3/4")).toEqual([{ name: "set_meter", args: { meter: "3/4" } }]);
    expect(localRoute("6/8")).toEqual([{ name: "set_meter", args: { meter: "6/8" } }]);
    expect(localRoute("play it in 4/4")).toEqual([{ name: "set_meter", args: { meter: "4/4" } }]);
  });
});

describe("undo", () => {
  it("hears the ways people say it", () => {
    for (const x of ["undo", "undo that", "go back", "take that back", "never mind"]) expect(localRoute(x)).toEqual([{ name: "undo", args: {} }]);
  });
});
