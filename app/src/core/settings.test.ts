import { describe, expect, it } from "vitest";
import { sanitizeSettings } from "./controls/sanitize";
import { DEFAULT_SETTINGS, type Settings } from "./settings";

const saved = (x: object) => sanitizeSettings(x as Partial<Settings>);

describe("settings saved by an earlier version", () => {
  it("'next beat' becomes 'next bar'; the other timings stay", () => {
    expect(saved({ quant: "beat" }).quant).toBe("bar");
    expect(saved({ quant: "bar" }).quant).toBe("bar");
    expect(saved({ quant: "none" }).quant).toBe("none");
    expect(saved({ quant: "nonsense" }).quant).toBe("none");
  });

  it("MIDI output, clock and muting load exactly as they were saved", () => {
    for (const x of [{ midiOut: "IAC Driver Bandmate", clockIn: "", mute: false }, { midiOut: "", clockIn: "auto", mute: true }, { midiOut: "Other", clockIn: "Some clock", mute: true }]) {
      expect(saved({ ...DEFAULT_SETTINGS, ...x })).toMatchObject(x);
    }
  });

  it("recognizing speech on this computer stays on under its new name, and the rest starts with the browser's own", () => {
    expect(saved({ localSpeech: true }).hearing).toBe("browser here");
    expect(saved({ localSpeech: false }).hearing).toBe("browser");
    expect(saved({ localSpeech: true, hearing: "own" }).hearing).toBe("own");
    expect(saved({ localSpeech: true })).not.toHaveProperty("localSpeech");
    expect(saved({}).hearing).toBe("browser");
    expect(saved({ hearing: "a trumpet" }).hearing).toBe("browser");
  });
});
