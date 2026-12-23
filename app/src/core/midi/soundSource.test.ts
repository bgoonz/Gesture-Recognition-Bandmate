import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS, type Settings } from "../settings";
import { describeCustom, fromComputer, fromLogic, logicPort, soundSource } from "./soundSource";

const PORT = "IAC Driver Bandmate";
const CLOCK = "IAC Driver Bandmate Clock";
const s = (x: Partial<Settings>): Settings => ({ ...DEFAULT_SETTINGS, ...x });

describe("sound source", () => {
  it("starts on this computer", () => expect(soundSource(DEFAULT_SETTINGS)).toBe("computer"));

  it("never plays twice, or not at all, whatever was set before", () => {
    for (const midiOut of ["", PORT, "Other"]) for (const clockIn of ["", "auto", "Other clock"]) for (const mute of [true, false]) {
      const before = s({ midiOut, clockIn, mute });
      const logic = { ...before, ...fromLogic(PORT) };
      expect(logic).toMatchObject({ midiOut: PORT, clockIn: "auto", mute: true });
      expect(soundSource(logic)).toBe("logic");
      const computer = { ...before, ...fromComputer() };
      expect(computer).toMatchObject({ midiOut: "", mute: false });
      expect(soundSource(computer)).toBe("computer");
    }
  });

  it("calls anything else custom, and says what it does", () => {
    const twice = s({ midiOut: PORT });
    expect(soundSource(twice)).toBe("custom");
    expect(describeCustom(twice)).toContain("hear everything twice");
    const silent = s({ mute: true });
    expect(soundSource(silent)).toBe("custom");
    expect(describeCustom(silent)).toContain("nothing is heard");
    const ownClock = s({ midiOut: PORT, mute: true, clockIn: "" });
    expect(soundSource(ownClock)).toBe("custom");
    expect(describeCustom(ownClock)).toContain("clock set by hand");
  });
});

describe("the port to Logic", () => {
  it("is the Bandmate bus, never the clock bus", () => {
    expect(logicPort([CLOCK, PORT, "USB Piano"], "")).toEqual({ kind: "found", name: PORT });
    expect(logicPort([CLOCK], "")).toEqual({ kind: "none" });
  });
  it("keeps a connected port chosen before", () => expect(logicPort([PORT, "Studio bus"], "Studio bus")).toEqual({ kind: "found", name: "Studio bus" }));
  it("asks when it isn't clear", () => {
    expect(logicPort(["IAC Driver Bus 1"], "")).toEqual({ kind: "choose", names: ["IAC Driver Bus 1"] });
    expect(logicPort([PORT, "Bandmate 2", "USB Piano"], "gone")).toEqual({ kind: "choose", names: [PORT, "Bandmate 2"] });
  });
  it("finds none among Windows' and Linux's own synths", () => expect(logicPort(["Microsoft GS Wavetable Synth", "Midi Through Port-0"], "")).toEqual({ kind: "none" }));
});
