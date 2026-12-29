import { describe, expect, it } from "vitest";
import { ClockSync } from "./clockSync";

describe("ClockSync", () => {
  it("goes by the quickest answer", () => {
    const sync = new ClockSync();
    sync.add(100, 1101, 102); // 1000 ahead
    sync.add(200, 1208, 210); // slow, and 3 off
    expect(sync.toThere(500)).toBe(1500);
    expect(sync.toHere(1500)).toBe(500);
  });

  it("forgets old answers", () => {
    const sync = new ClockSync();
    sync.add(0, 1000, 0);
    for (let i = 1; i <= 8; i++) sync.add(i * 100, i * 100 + 1000.5 + 1, i * 100 + 2);
    expect(sync.toThere(0)).toBe(1000.5);
  });

  it("starts over when a clock jumped, as after sleep", () => {
    const sync = new ClockSync();
    sync.add(100, 1100, 100);
    sync.add(200, 9202, 204);
    expect(sync.toThere(0)).toBe(9000);
  });
});
