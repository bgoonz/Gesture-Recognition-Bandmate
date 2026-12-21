import { describe, expect, it } from "vitest";
import { WakeParser } from "./wake";

describe("WakeParser", () => {
  it("takes the command after the wake word in one breath", () => {
    const p = new WakeParser();
    expect(p.feed("kazoo bring in", false, 0)).toEqual({ kind: "wake" });
    expect(p.feed("kazoo bring in the congas", false, 100)).toBeNull();
    expect(p.feed("Kazoo, bring in the congas", true, 200)).toEqual({ kind: "command", text: "bring in the congas" });
  });

  it("accepts common misspellings and 'hey'", () => {
    const p = new WakeParser();
    expect(p.feed("hey kazu go to the four chord", true, 0)).toEqual({ kind: "command", text: "go to the four chord" });
    expect(p.feed("ka zoo louder", true, 0)).toEqual({ kind: "command", text: "louder" });
  });

  it("ignores speech without the wake word", () => {
    const p = new WakeParser();
    expect(p.feed("bring in the congas", false, 0)).toBeNull();
    expect(p.feed("bring in the congas", true, 0)).toBeNull();
  });

  it("a lone wake word opens a short window for the next sentence", () => {
    const p = new WakeParser({ windowMs: 5000 });
    expect(p.feed("Kazoo", true, 0)).toEqual({ kind: "wake" });
    expect(p.awake).toBe(true);
    expect(p.feed("drone on", true, 2000)).toEqual({ kind: "command", text: "drone on" });
    expect(p.awake).toBe(false);
    p.feed("Kazoo", true, 10000);
    expect(p.feed("drone off", true, 16000)).toBeNull(); // too late
  });

  it("runs 'Kazoo, stop' before the recognizer settles, and only once", () => {
    const p = new WakeParser();
    expect(p.feed("kazoo stop", false, 0)).toEqual({ kind: "command", text: "stop" });
    expect(p.feed("kazoo stop everything", false, 50)).toBeNull();
    expect(p.feed("Kazoo, stop everything.", true, 100)).toBeNull();
  });
});
