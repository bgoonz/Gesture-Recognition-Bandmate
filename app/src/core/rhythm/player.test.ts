import { describe, expect, it } from "vitest";
import { InternalClock } from "../clock/internalClock";
import { PatternPlayer } from "./player";

describe("PatternPlayer", () => {
  it("starts on the next bar, follows the chord and stops on a bar", () => {
    let t = 0;
    const clock = new InternalClock({ bpm: 120, now: () => t });
    clock.start({ tick: false });
    const sent: number[][] = [];
    const p = new PatternPlayer({ out: { send: (b) => void sent.push(b) }, clock, chord: () => ({ rootPc: 7, voicing: [55, 59, 62] }), now: () => t });
    t = 100;
    p.start("bassGroove");
    for (; t < 1900; t += 15) p.tick();
    expect(sent.filter((b) => b[0] === 0x94).length).toBe(0); // nothing before bar 2 (2000 ms)
    for (; t < 3900; t += 15) p.tick();
    const ons = sent.filter((b) => b[0] === 0x94);
    expect(ons.length).toBe(8);
    expect(ons[0][1] % 12).toBe(7); // G root
    p.stop("bassGroove");
    expect(p.isOn("bassGroove")).toBe(false);
    for (; t < 6000; t += 15) p.tick();
    expect(p.pendingChanges().length).toBe(0);
  });
});
