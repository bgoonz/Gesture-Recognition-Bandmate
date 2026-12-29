import { afterEach, describe, expect, it, vi } from "vitest";
import { BandmateMidiEngine } from "../core/midi/engine";
import { BarGrid } from "../core/music/meter";
import { Arranger } from "./arranger";
import type { Bandmate } from "./Bandmate";

/** The parts of the app the arranger uses, with one bar a second and nothing playing yet. */
function setUp() {
  const engine = new BandmateMidiEngine();
  engine.quantize = "none";
  const app = {
    engine,
    clock: { running: true, beatsPerBar: 4, bpm: 240, epoch: 0, position: (t: number) => t / 250, timeAt: (p: number) => p * 250 },
    bars: new BarGrid(),
    progression: { current: null, release: () => {} },
    loops: { layers: [], player: { stop: () => {} } },
    player: { currentMeter: "4/4", list: () => [], parts: () => [], stopAllAtBar: () => {} },
    droneOn: false,
    renderNow: () => {},
  };
  let now = 100;
  vi.spyOn(performance, "now").mockImplementation(() => now);
  const arranger = new Arranger(app as unknown as Bandmate);
  const runBar = () => {
    for (const end = now + 1000; now < end; now += 20) arranger.tick();
  };
  return { engine, arranger, runBar };
}

describe("Arranger", () => {
  afterEach(() => vi.restoreAllMocks());

  it.each([
    ["by name", (e: BandmateMidiEngine) => e.setNamedChord(11, "minor"), "Bm"],
    ["of the key", (e: BandmateMidiEngine) => e.setChord(4), "G"],
    ["changed by a modifier", (e: BandmateMidiEngine) => e.setChord(0, "minor"), "Cm"],
    ["by name, changed by a modifier", (e: BandmateMidiEngine) => e.setNamedChord(11, "minor", "major"), "B"],
  ])("drops out and comes back when only a chord %s is playing", (_, play, name) => {
    const { engine, arranger, runBar } = setUp();
    play(engine);
    expect(arranger.dropOut()).toBe("dropping out at the next bar");
    runBar();
    expect(engine.held.pad).toEqual([]);
    expect(arranger.comeBack()).toBe("back in at the next bar");
    runBar();
    expect(engine.currentChord?.name).toBe(name);
    expect(engine.held.pad.length).toBeGreaterThan(0);
  });

  it("says so when nothing is playing", () => {
    expect(setUp().arranger.dropOut()).toBe("nothing is playing");
  });
});
