import { describe, expect, it } from "vitest";
import { InternalClock } from "../clock/internalClock";
import { Scheduler } from "../scheduler/scheduler";
import { BandmateMidiEngine } from "./engine";

const sink = () => {
  const sent: number[][] = [];
  return { sent, send: (b: number[]) => void sent.push(b) };
};

describe("BandmateMidiEngine", () => {
  it("plays a chord on pad, keys and bass, legato on change", () => {
    const out = sink();
    const e = new BandmateMidiEngine({ output: out });
    e.setKey("C", "major");
    e.setChord(0);
    expect(out.sent.filter((b) => b[0] === 0x90).length).toBe(3);
    expect(out.sent.filter((b) => b[0] === 0x91).length).toBe(3);
    expect(out.sent.filter((b) => b[0] === 0x92).length).toBe(1);
    out.sent.length = 0;
    e.setChord(5); // Am shares C and E with C major: only the moving note changes
    expect(out.sent.filter((b) => b[0] === 0x90).length).toBe(1);
    expect(e.currentChord?.name).toBe("Am");
  });

  it("sends scenes, stop all and macros on channel 16", () => {
    const out = sink();
    const e = new BandmateMidiEngine({ output: out });
    e.launchScene(3);
    expect(out.sent[0]).toEqual([0x9f, 38, 127]);
    e.setMacro(1, 200);
    expect(out.sent.at(-1)).toEqual([0xbf, 21, 127]);
    out.sent.length = 0;
    e.stopAll();
    expect(out.sent[0]).toEqual([0x9f, 48, 127]);
    expect(out.sent.some((b) => b[1] === 123)).toBe(true);
  });

  it("waits for the bar when quantized", () => {
    let t = 0;
    const clock = new InternalClock({ bpm: 120, now: () => t });
    clock.start();
    const out = sink();
    const scheduler = new Scheduler({ clock, ticker: { start() {}, stop() {} }, now: () => t });
    const e = new BandmateMidiEngine({ output: out, scheduler });
    e.quantize = "bar";
    t = 100;
    e.setChord(0);
    expect(out.sent.length).toBe(0);
    t = 2000; // bar 2 starts at 2000 ms at 120 BPM
    scheduler.tick();
    expect(out.sent.length).toBe(7);
  });
});

describe("chords by name and tones", () => {
  it("plays Bm whatever the key, and drones one note with its octave", () => {
    const sent: number[][] = [];
    const e = new BandmateMidiEngine({ output: { send: (b) => void sent.push(b) } });
    e.quantize = "none";
    e.setKey("F", "major");
    expect(e.setNamedChord(11, "minor").name).toBe("Bm");
    expect(e.held.pad.map((n) => n % 12).sort((a, b) => a - b)).toEqual([2, 6, 11]);
    e.droneNote(2);
    expect(e.held.drone).toEqual([38, 50]);
  });

  it("gives the bass and arpeggio a scale for a chord by name, and for one in a loop", () => {
    const e = new BandmateMidiEngine();
    e.quantize = "none";
    e.setKey("D", "major");
    e.setNamedChord(11, "minor");
    expect([0, 2, 4, 7].map((n) => e.scaleAbove(n))).toEqual([0, 3, 7, 12]);
    e.playChordAt({ root: 7, quality: "major" }, 0);
    expect(e.currentChord?.name).toBe("G");
    expect(e.scaleAbove(2)).toBe(4);
    e.playChordAt({ degree: 1 }, 0);
    expect(e.currentChord?.name).toBe("Em");
    expect(e.scaleAbove(2)).toBe(3);
  });

  it("remembers the held chord the way it was asked for, so it can be brought back", () => {
    const e = new BandmateMidiEngine();
    e.quantize = "none";
    e.setNamedChord(7, "major");
    expect(e.chord).toEqual({ root: 7, quality: "major" });
    expect(e.chordDegree).toBeNull();
    const { chord, held: { pad } } = e;
    e.playChordAt(null, 0);
    expect(e.chord).toBeNull();
    e.playChordAt(chord, 0);
    expect(e.held.pad).toEqual(pad);
  });
});

describe("chords changed by a modifier", () => {
  it("moves only the notes that change, and patterns follow the new chord until the next one", () => {
    const sent: number[][] = [];
    const e = new BandmateMidiEngine({ output: { send: (b) => void sent.push(b) } });
    e.quantize = "none";
    e.setKey("D", "major");
    e.setChord(0);
    sent.length = 0;
    expect(e.setChord(0, "minor").name).toBe("Dm");
    expect(sent.filter((b) => b[0] === 0x90)).toHaveLength(1);
    expect(e.scaleAbove(2)).toBe(3);
    e.setChord(0);
    expect(e.scaleAbove(2)).toBe(4);
  });

  it("survives the DAW port coming back", () => {
    const later: (() => void)[] = [];
    const e = new BandmateMidiEngine({ scheduler: { schedule: (_, fn) => fn(), after: (_, fn) => void later.push(fn) } });
    e.setNamedChord(7, "major", "minor");
    e.resync();
    expect(e.currentChord).toBeNull();
    later.forEach((fn) => fn());
    expect(e.currentChord?.name).toBe("Gm");
  });
});
