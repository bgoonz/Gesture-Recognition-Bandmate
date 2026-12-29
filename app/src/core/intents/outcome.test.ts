import { describe, expect, it } from "vitest";
import type { Playing } from "../music/playing";
import type { Part } from "../rhythm/part";
import type { Intent } from "./intents";
import { outcomeOf, type OutcomeContext } from "./outcome";

const music = (p: Partial<Playing> = {}): Playing => ({ chord: null, progression: null, drone: false, droneNote: null, rhythms: [], parts: [], loop: [], ...p });
const say = (intent: Intent, c: Partial<OutcomeContext> = {}) => outcomeOf(intent, { before: null, after: null, chord: null, wasPaused: false, isPaused: false, ...c });
const part = (name: string): Part => ({ id: name, name, kind: "drums", meter: "4/4", code: "", request: "" });

describe("what a sign did", () => {
  it("tells in from out for the same sign", () => {
    const congas: Intent = { type: "RHYTHM_TOGGLE", pattern: "congas" };
    expect(say(congas, { after: music({ rhythms: ["congas"] }) })).toBe("Congas in");
    expect(say(congas, { before: music({ rhythms: ["congas"] }) })).toBe("Congas out");
    expect(say({ type: "DRONE_TOGGLE" }, { after: music({ drone: true }) })).toBe("Drone on");
    expect(say({ type: "DRONE_TOGGLE" }, { before: music({ drone: true }) })).toBe("Drone off");
    expect(say({ type: "DRONE_NOTE", note: 2 }, { after: music({ drone: true, droneNote: 2 }) })).toBe("D drone on");
  });

  it("says what came in when one part takes another's place", () => {
    const after = music({ parts: [part("half time")] });
    expect(say({ type: "PART_TOGGLE", part: part("half time") }, { before: music({ parts: [part("rock")] }), after })).toBe("Half time in");
  });

  it("names a muted layer by what went, and is silent when nothing did", () => {
    const mute: Intent = { type: "LAYER_TOGGLE", layer: "percussion" };
    expect(say(mute, { before: music({ rhythms: ["shaker", "congas"] }) })).toBe("Shaker + congas out");
    expect(say(mute)).toBeNull();
  });

  it("uses the kind of a part whose name is too long to read", () => {
    expect(say({ type: "PART_TOGGLE", part: part("x") }, { after: music({ parts: [part("kick, snare and hi-hats")] }) })).toBe("Drums in");
  });

  it("follows the Stop sign both ways", () => {
    expect(say({ type: "PAUSE" }, { isPaused: true })).toBe("Paused");
    expect(say({ type: "PAUSE" }, { wasPaused: true })).toBe("Carrying on");
    expect(say({ type: "PAUSE" })).toBeNull();
  });

  it("names chords and timed stops", () => {
    expect(say({ type: "SET_CHORD", degree: 3 }, { chord: "G" })).toBe("G");
    expect(say({ type: "STOP_FOR", what: { type: "RHYTHM_STOP" }, bars: 4 })).toBe("Rhythms out");
  });
});
