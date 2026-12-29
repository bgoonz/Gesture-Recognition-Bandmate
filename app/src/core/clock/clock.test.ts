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

  it("reads the tempo and the coming bar through the jitter of the ticks", () => {
    const mc = new MidiClock({ now: () => 0 });
    mc.handle([0xfa], 0);
    const tick = 500 / 24;
    const jitter = (i: number) => Math.sin(i * 12.9898) * 2; // up to 2 ms either way
    for (let i = 0; i < 240; i++) {
      mc.handle([0xf8], i * tick + jitter(i));
      if (i < 48) continue;
      const bar = Math.ceil(i / 96) * 4;
      expect(Math.abs(mc.timeAt(bar) - bar * 500)).toBeLessThan(3);
    }
    expect(mc.bpm).toBe(120);
  });

  it("follows a tempo change within a beat", () => {
    const mc = new MidiClock({ now: () => 0 });
    mc.handle([0xfa], 0);
    let t = 0;
    for (let i = 0; i < 96; i++) mc.handle([0xf8], (t += 500 / 24));
    for (let i = 0; i < 24; i++) mc.handle([0xf8], (t += 600 / 24));
    expect(mc.bpm).toBeCloseTo(100, 0);
  });

  it("after a long stop, Start waits at the downbeat for the first tick", () => {
    let t = 0;
    const mc = new MidiClock({ now: () => t });
    mc.handle([0xfa], 0);
    mc.handle([0xf8], 0);
    mc.handle([0xfc], 10);
    t = 60_000;
    mc.handle([0xfa], t);
    t += 5;
    expect(mc.position()).toBe(0);
  });

  describe("the DAW's clock is lost mid-song", () => {
    /** Logic at 126 BPM, the app's own tempo 90. */
    const tick = 60000 / 126 / 24;
    function song() {
      const time = { t: 0 };
      const own = new InternalClock({ bpm: 90, now: () => time.t });
      own.start();
      const router = new ClockRouter(own, () => time.t);
      const daw = (router.external = new MidiClock({ now: () => time.t }));
      const lost: boolean[] = [];
      router.onLost = (x) => lost.push(x);
      daw.handle([0xfa], 0);
      /** Let time pass, with or without ticks getting through. Returns the biggest step the beat took away from Logic's. */
      const play = (from: number, to: number, heard: boolean) => {
        let worst = 0;
        for (let i = from; i < to; i++) {
          time.t = i * tick;
          if (heard) daw.handle([0xf8], time.t);
          worst = Math.max(worst, Math.abs(router.position() - i / 24));
        }
        return worst;
      };
      return { time, own, router, daw, lost, play };
    }

    it("the app keeps the beat and tempo, and hands back when the ticks return", () => {
      const { router, daw, lost, play } = song();
      play(0, 100, true);
      const { epoch } = router;
      expect(play(100, 400, false)).toBeLessThan(0.01);
      expect(router.following).toBe(false);
      expect(router.lost).toBe(true);
      expect(router.bpm).toBe(126);
      expect(play(400, 500, true)).toBeLessThan(0.01);
      expect(router.following).toBe(true);
      expect(daw.ticks).toBe(499); // the ticks that were missed are counted
      expect(router.epoch).toBe(epoch); // nothing that waits for a bar noticed
      expect(lost).toEqual([true, false]);
    });

    it("does not trust a few stray ticks", () => {
      const { router, play } = song();
      play(0, 100, true);
      play(100, 200, false);
      play(200, 210, true);
      expect(router.following).toBe(false);
    });

    it("Start puts Logic back in charge at once, from the top", () => {
      const { router, daw, time, play } = song();
      play(0, 100, true);
      play(100, 200, false);
      const { epoch } = router;
      daw.handle([0xfa], time.t);
      daw.handle([0xf8], time.t);
      expect(router.following).toBe(true);
      expect(router.position()).toBe(0);
      expect(router.epoch).not.toBe(epoch);
    });

    it("a tempo set by hand meanwhile is kept until then", () => {
      const { own, router, play } = song();
      play(0, 100, true);
      play(100, 200, false);
      expect(router.following).toBe(false);
      own.setBpm(100);
      expect(router.bpm).toBe(100);
    });
  });

  it("tap tempo", () => {
    const tap = new TapTempo();
    expect(tap.tap(0)).toBeNull();
    tap.tap(500);
    expect(tap.tap(1000)).toBe(120);
  });
});

it("measures how unevenly the DAW's ticks arrive", () => {
  const jitterOf = (wobble: number) => {
    const mc = new MidiClock({ now: () => 0 });
    mc.handle([0xfa], 0);
    for (let i = 0; i < 48; i++) mc.handle([0xf8], 1000 + i * 20 + (i % 2) * wobble);
    return mc.jitterMs;
  };
  expect(jitterOf(0)).toBeCloseTo(0, 5);
  expect(jitterOf(5)).toBeCloseTo(5, 0);
});
