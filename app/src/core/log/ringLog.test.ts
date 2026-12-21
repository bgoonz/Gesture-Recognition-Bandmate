import { describe, expect, it } from "vitest";
import { RingLog } from "./ringLog";

describe("RingLog", () => {
  it("lists newest first and drops the oldest past its capacity", () => {
    const log = new RingLog<number>(3);
    [1, 2].forEach((n) => log.push(n));
    expect(log.newestFirst()).toEqual([2, 1]);
    [3, 4, 5].forEach((n) => log.push(n));
    expect(log.newestFirst()).toEqual([5, 4, 3]);
  });

  it("starts over after clear", () => {
    const log = new RingLog<string>(2);
    ["a", "b", "c"].forEach((x) => log.push(x));
    log.clear();
    expect(log.newestFirst()).toEqual([]);
    log.push("d");
    expect(log.newestFirst()).toEqual(["d"]);
  });

  it("returns a copy", () => {
    const log = new RingLog<number>(2);
    log.push(1);
    log.newestFirst().push(9);
    expect(log.newestFirst()).toEqual([1]);
  });
});
