import { describe, expect, it } from "vitest";
import { asTools } from "./fakeTalk";
import { localRoute as route } from "./router";

const localRoute = (t: string) => asTools(route(t));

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
    expect(localRoute("make tilt do something wild")).toBeNull();
  });
});

describe("time signatures", () => {
  it("congas in 6/8, however it's written", () => {
    const both = [{ name: "set_meter", args: { meter: "6/8" } }, { name: "rhythm", args: { pattern: "congas", on: true } }];
    expect(localRoute("can you play the congas in 6/8")).toEqual(both);
    expect(localRoute("congas in six eight")).toEqual(both);
  });

  it("a rhythm in 5/8, however it's written", () => {
    const both = [{ name: "set_meter", args: { meter: "5/8" } }, { name: "rhythm", args: { pattern: "congas", on: true } }];
    for (const t of ["can you play a rhythm in five eight", "play a rhythm in 5/8", "congas in 5/8", "can you play a 5/8 rhythm"]) expect(localRoute(t)).toEqual(both);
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

describe("chord progressions", () => {
  const prog = (degrees: number[], bars = 1) => ({ name: "play_progression", args: { chords: degrees.map((degree) => ({ degree, bars })) } });
  it("degrees, however they're written", () => {
    for (const x of ["play a one four five", "1-4-5", "play one then four then five", "loop 145", "one for five", "play the one to the four to the five"]) expect(localRoute(x)).toEqual([prog([1, 4, 5])]);
    expect(localRoute("play a 1 5 6 4 progression, two bars each")).toEqual([prog([1, 5, 6, 4], 2)]);
    expect(localRoute("play a one three four")).toEqual([prog([1, 3, 4])]);
  });
  it("by name, or no details at all", () => {
    expect(localRoute("give me a twelve bar blues")).toEqual([{ name: "play_progression", args: { name: "blues" } }]);
    for (const x of ["play a chord progression", "put a chord progression over that", "okay now put some chords on top"]) {
      expect(localRoute(x)).toEqual([{ name: "play_progression", args: {} }]);
    }
  });
  it("together with a rhythm and a time signature", () => {
    expect(localRoute("play congas in 6/8 with a one four five")).toEqual([
      { name: "set_meter", args: { meter: "6/8" } }, { name: "rhythm", args: { pattern: "congas", on: true } }, prog([1, 4, 5]),
    ]);
    expect(localRoute("okay can you make them 6/8")).toEqual([{ name: "set_meter", args: { meter: "6/8" } }]);
  });
  it("stops, and leaves what it doesn't fully understand to the AI", () => {
    expect(localRoute("stop the chord progression")).toEqual([{ name: "stop_progression", args: {} }]);
    expect(localRoute("play a sad chord progression")).toBeNull();
    expect(localRoute("play a one four five in E minor")?.map((c) => c.name)).toEqual(["set_key", "play_progression"]);
  });
  it("leaves tempo and single chords alone", () => {
    expect(localRoute("tempo 145")).toEqual([{ name: "set_tempo", args: { bpm: 145 } }]);
    expect(localRoute("go to the four chord")).toEqual([{ name: "set_chord", args: { degree: 4 } }]);
  });
});
