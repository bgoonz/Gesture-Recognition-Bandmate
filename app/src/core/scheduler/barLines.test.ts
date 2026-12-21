import { describe, expect, it } from "vitest";
import { BarGrid } from "../music/meter";
import { BarTimer } from "./barLines";

describe("BarTimer", () => {
  it("runs things a number of bar lines from now, also from inside another", () => {
    let t = 1000;
    const clock = { running: true, beatsPerBar: 4, bpm: 60, epoch: 0, position: (x = t) => x / 1000, timeAt: (p: number) => p * 1000 };
    const timer = new BarTimer({ clock, bars: new BarGrid(), now: () => t });
    const ran: [string, number][] = [];
    timer.after(1, (at) => {
      ran.push(["out", at]);
      timer.after(2, (back) => ran.push(["in", back]));
    });
    for (; t < 20000; t += 10) timer.tick();
    expect(ran).toEqual([["out", 4000], ["in", 12000]]);
  });
});
