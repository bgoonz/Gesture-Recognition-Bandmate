import { describe, expect, it } from "vitest";
import { InternalClock, TapTempo } from "./internalClock";
import { ClockRouter, MidiClock } from "./midiClock";

describe("clocks", () => {
  it("follows MIDI clock ticks, tempo and transport", () => {
    let t = 0;
    const mc = new MidiClock({ now: () => t });
    mc.handle([0xfa], 0);
    for (let i = 1; i <= 48; i++) {
      t = i * (500 / 24); // 120 BPM
      mc.handle([0xf8], t);
    }
    expect(mc.bpm).toBeCloseTo(120, 0);
    expect(mc.position(t)).toBeCloseTo(2, 1);
    let fired = false;
    mc.schedule(() => (fired = true), "bar");
    for (let i = 49; i <= 96; i++) mc.handle([0xf8], i * (500 / 24));
    expect(fired).toBe(true);
  });

  it("router uses the DAW clock only while its transport runs", () => {
    const r = new ClockRouter(new InternalClock({ now: () => 0 }));
    r.external = new MidiClock({ now: () => 0 });
    expect(r.following).toBe(false);
    r.external.handle([0xfa]);
    expect(r.following).toBe(true);
    r.external.handle([0xfc]);
    expect(r.following).toBe(false);
  });

  it("tap tempo", () => {
    const tap = new TapTempo();
    expect(tap.tap(0)).toBeNull();
    tap.tap(500);
    expect(tap.tap(1000)).toBe(120);
  });
});
