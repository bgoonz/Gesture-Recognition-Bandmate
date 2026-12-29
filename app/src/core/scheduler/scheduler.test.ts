import { describe, expect, it } from "vitest";
import { InternalClock } from "../clock/internalClock";
import { ClockRouter, MidiClock } from "../clock/midiClock";
import { BandmateMidiEngine } from "../midi/engine";
import { LOOKAHEAD_MS, PANIC_REPEAT_MS, Scheduler, type Ticker } from "./scheduler";

const fakeTicker = () => {
  const t: Ticker & { running: boolean } = { running: false, start: () => void (t.running = true), stop: () => void (t.running = false) };
  return t;
};

/** An internal clock at 120 BPM (a bar is 2000 ms), started at 0, and a scheduler on a fake time. */
function setup() {
  const time = { t: 0 };
  const clock = new InternalClock({ bpm: 120, now: () => time.t });
  clock.start();
  const ticker = fakeTicker();
  const rebased: number[] = [];
  const scheduler = new Scheduler({ clock, ticker, now: () => time.t, onRebase: () => rebased.push(time.t) });
  return { time, clock, ticker, scheduler, rebased };
}

describe("Scheduler", () => {
  it("hands a bar change out ahead of the bar, once, stamped with the bar's time", () => {
    const { time, scheduler } = setup();
    const got: (number | undefined)[] = [];
    time.t = 100;
    scheduler.schedule("bar", (at) => got.push(at));
    time.t = 2000 - LOOKAHEAD_MS - 5;
    scheduler.tick();
    expect(got).toEqual([]); // still outside the look-ahead window
    time.t = 2000 - LOOKAHEAD_MS + 5;
    scheduler.tick();
    scheduler.tick();
    expect(got).toEqual([2000]);
  });

  it("changes on a beat or bar boundary, whichever was asked for, in order", () => {
    const { time, scheduler } = setup();
    const got: string[] = [];
    time.t = 100;
    scheduler.schedule("bar", () => got.push("bar"));
    scheduler.schedule("beat", (at) => got.push(`beat@${at}`));
    time.t = 2000;
    scheduler.tick();
    expect(got).toEqual(["beat@500", "bar"]);
  });

  it("plays right away, with no timestamp, when quantize is none or the clock is stopped", () => {
    const { clock, scheduler } = setup();
    const got: (number | undefined)[] = [];
    scheduler.schedule("none", (at) => got.push(at));
    clock.stop();
    scheduler.schedule("bar", (at) => got.push(at));
    expect(got).toEqual([undefined, undefined]);
  });

  it("clearPending drops waiting changes but keeps timed calls", () => {
    const { time, scheduler } = setup();
    const got: string[] = [];
    scheduler.schedule("bar", () => got.push("change"));
    scheduler.after(50, () => got.push("timed"));
    scheduler.clearPending();
    time.t = 3000;
    scheduler.tick();
    expect(got).toEqual(["timed"]);
  });

  it("a stopped clock never swallows a change: it plays at once and onRebase is told", () => {
    const { time, clock, scheduler, rebased } = setup();
    const got: (number | undefined)[] = [];
    time.t = 100;
    scheduler.schedule("bar", (at) => got.push(at));
    time.t = 200;
    clock.stop();
    scheduler.tick();
    expect(got).toEqual([undefined]);
    expect(rebased).toEqual([200]);
  });

  it("runs sources and timed calls from the same tick, and stops its ticker on dispose", () => {
    const { time, ticker, scheduler } = setup();
    let ticks = 0;
    scheduler.addSource(() => ticks++);
    scheduler.start();
    expect(ticker.running).toBe(true);
    scheduler.tick();
    expect(ticks).toBe(1);
    let fired = 0;
    scheduler.after(30, () => fired++);
    time.t = 29;
    scheduler.tick();
    expect(fired).toBe(0);
    time.t = 30;
    scheduler.tick();
    scheduler.tick();
    expect(fired).toBe(1);
    scheduler.dispose();
    expect(ticker.running).toBe(false);
  });

  it("when the DAW's ticks stop, a waiting change still lands on the bar it was waiting for", () => {
    const time = { t: 0 };
    const internal = new InternalClock({ bpm: 120, now: () => time.t });
    internal.start();
    const midi = new MidiClock({ now: () => time.t });
    const router = new ClockRouter(internal, () => time.t);
    router.external = midi;
    const rebased: number[] = [];
    const scheduler = new Scheduler({ clock: router, ticker: fakeTicker(), now: () => time.t, onRebase: () => rebased.push(time.t) });
    midi.handle([0xfa], 0);
    for (let i = 0; i < 12; i++) midi.handle([0xf8], i * (500 / 24));
    time.t = 11 * (500 / 24);
    scheduler.tick();
    expect(router.following).toBe(true);
    const got: (number | undefined)[] = [];
    scheduler.schedule("bar", (at) => got.push(at));
    while (time.t < 2000) {
      time.t += 10; // no more ticks
      scheduler.tick();
    }
    expect(router.following).toBe(false);
    expect(got.map((at) => Math.round(at!))).toEqual([2000]);
    expect(rebased.length).toBe(1); // only the DAW's start
  });
});

describe("BandmateMidiEngine through the scheduler", () => {
  const record = () => {
    const sent: { bytes: number[]; at?: number }[] = [];
    return { sent, send: (bytes: number[], at?: number) => void sent.push({ bytes, at }) };
  };

  it("sends a quantized chord and drone with the bar's timestamp, before the bar", () => {
    const { time, scheduler } = setup();
    const out = record();
    const e = new BandmateMidiEngine({ output: out, scheduler });
    e.quantize = "bar";
    time.t = 100;
    e.setChord(0);
    e.droneOn();
    time.t = 2000 - LOOKAHEAD_MS - 5;
    scheduler.tick();
    expect(out.sent).toEqual([]);
    time.t = 2000 - LOOKAHEAD_MS + 5;
    scheduler.tick();
    expect(out.sent.length).toBe(10); // 3 pad + 3 keys + 1 bass + 3 drone
    expect(out.sent.every((m) => m.at === 2000)).toBe(true);
  });

  it("panic sends again once the queued look-ahead has played, and leaves nothing hanging", () => {
    const { time, scheduler } = setup();
    const out = record();
    const e = new BandmateMidiEngine({ output: out, scheduler });
    e.quantize = "none";
    e.setChord(0);
    out.sent.length = 0;
    e.panic();
    const first = out.sent.length;
    expect(out.sent.filter((m) => m.bytes[1] === 123).length).toBe(8); // All Notes Off on every contract channel
    time.t = PANIC_REPEAT_MS - 1;
    scheduler.tick();
    expect(out.sent.length).toBe(first);
    time.t = PANIC_REPEAT_MS;
    scheduler.tick();
    expect(out.sent.length).toBe(first * 2);
    expect(e.held.pad).toEqual([]);
  });

  it("after the port comes back it silences it and restarts the chord and drone", () => {
    const { time, scheduler } = setup();
    const out = record();
    const e = new BandmateMidiEngine({ output: out, scheduler });
    e.quantize = "none";
    e.setChord(3);
    e.droneNote(9);
    e.setMacro(2, 99);
    const drone = e.held.drone;
    out.sent.length = 0;
    e.resync();
    expect(e.currentChord).toBeNull();
    expect(out.sent.some((m) => m.bytes[1] === 123)).toBe(true);
    time.t = PANIC_REPEAT_MS + 10;
    scheduler.tick();
    expect(e.currentChord?.numeral).toBe("IV");
    expect(e.held.drone).toEqual(drone); // the same note, not the key's own drone
    expect(out.sent.some((m) => m.bytes[1] === 22 && m.bytes[2] === 99)).toBe(true); // knobs too
  });
});
