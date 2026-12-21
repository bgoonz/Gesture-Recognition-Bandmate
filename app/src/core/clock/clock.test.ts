import { describe, expect, it } from "vitest";
import { InternalClock, TapTempo } from "./internalClock";
import { ClockRouter, MidiClock } from "./midiClock";

describe("clocks", () => {
  it("follows MIDI clock ticks, tempo and transport; the first tick after Start is the downbeat", () => {
    let t = 0;
    const mc = new MidiClock({ now: () => t });
    mc.handle([0xfa], 0);
    const tick = 500 / 24; // 120 BPM
    for (let i = 0; i < 48; i++) {
      t = 1000 + i * tick;
      mc.handle([0xf8], t);
    }
    expect(mc.bpm).toBeCloseTo(120, 0);
    expect(mc.ticks).toBe(47);
    expect(mc.position(t)).toBeCloseTo(47 / 24, 5);
    expect(mc.timeAt(0)).toBeCloseTo(1000, 5); // bar 1 is the first tick, not the one after it
    expect(mc.timeAt(4)).toBeCloseTo(3000, 5);
  });

  it("announces a beat on every 24th tick, starting with the first", () => {
    const mc = new MidiClock({ now: () => 0 });
    const beats: number[] = [];
    mc.onBeat = (b) => beats.push(b);
    mc.handle([0xfa], 0);
    for (let i = 0; i < 49; i++) mc.handle([0xf8], i * 20);
    expect(beats).toEqual([0, 1, 2]);
  });

  it("Song Position sets where the next tick lands", () => {
    const mc = new MidiClock({ now: () => 0 });
    mc.handle([0xfb], 0);
    mc.handle([0xf2, 16, 0], 0); // 16 sixteenths = bar 2
    mc.handle([0xf8], 100);
    expect(mc.position(100)).toBeCloseTo(4, 5);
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

  it("router drops the DAW clock when its ticks stop arriving", () => {
    let t = 0;
    const r = new ClockRouter(new InternalClock({ now: () => t }));
    r.external = new MidiClock({ now: () => t });
    r.external.handle([0xfa], 0);
    r.external.handle([0xf8], 0);
    t = 400;
    expect(r.following).toBe(true);
    t = 600;
    expect(r.following).toBe(false);
  });

  it("tap tempo", () => {
    const tap = new TapTempo();
    expect(tap.tap(0)).toBeNull();
    tap.tap(500);
    expect(tap.tap(1000)).toBe(120);
  });
});
