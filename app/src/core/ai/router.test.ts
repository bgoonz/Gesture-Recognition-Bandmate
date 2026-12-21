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
