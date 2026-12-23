import { describe, expect, it } from "vitest";
import { fixSigns, shownFix, toSensitivity, toStrict, undoFix, type SignFix } from "./tuning";

const start = { strict: 1, dwell: 200 };

describe("sensitivity in %", () => {
  it("runs the opposite way to strictness, and survives the round trip", () => {
    expect(toSensitivity(1)).toBe(100);
    expect(toSensitivity(2)).toBe(50);
    for (let p = 50; p <= 160; p++) expect(toSensitivity(toStrict(p))).toBe(p);
    expect(toSensitivity(toStrict(999))).toBe(160);
  });
});

describe("fixing a problem", () => {
  it("fires while drumming: stricter, held longer", () => {
    const f = fixSigns("fires while drumming", start, null);
    expect([toSensitivity(f.now.strict), f.now.dwell]).toEqual([90, 250]);
    expect(f.text).toBe("Signs now need a closer match (100% → 90%) and a longer hold (200 → 250 ms).");
  });
  it("gets missed: more relaxed, held shorter", () => {
    const f = fixSigns("gets missed", start, null);
    expect([toSensitivity(f.now.strict), f.now.dwell]).toEqual([110, 150]);
    expect(f.text).toBe("Signs now accept a looser match (100% → 110%) and a shorter hold (200 → 150 ms).");
  });

  it.each([
    ["fires while drumming", 50, 500, "Just playing"],
    ["gets missed", 160, 100, "record it again"],
  ] as const)("%s: stops at the limit and suggests re-recording", (problem, sensitivity, dwell, advice) => {
    let f: SignFix | null = null;
    let now = start;
    for (let i = 0; i < 20; i++) now = (f = fixSigns(problem, now, f)).now;
    expect([toSensitivity(now.strict), now.dwell]).toEqual([sensitivity, dwell]);
    expect(f!.text).toContain(advice);
    for (let i = 0; i < 20; i++) f = undoFix(f!); // all the way back, even from the limit
    expect(f!.now).toEqual(start);
    expect(f!.undo).toEqual([]);
  });

  it("never moves a hand-typed hold the wrong way", () => {
    expect(fixSigns("fires while drumming", { strict: 1, dwell: 900 }, null).now.dwell).toBe(900);
    expect(fixSigns("gets missed", { strict: 1, dwell: 50 }, null).now.dwell).toBe(50);
  });

  it("undoes one step at a time", () => {
    const one = fixSigns("gets missed", start, null);
    const two = fixSigns("gets missed", one.now, one);
    expect(undoFix(two).now).toEqual(one.now);
    expect(undoFix(undoFix(two)).now).toEqual(start);
    expect(undoFix(one).text).toBe("Put back: 100%, hold 200 ms.");
  });

  it("forgets its undo once the values are changed some other way", () => {
    const f = fixSigns("gets missed", start, null);
    expect(shownFix(f, f.now)).toBe(f);
    const byHand = { ...f.now, dwell: 700 };
    expect(shownFix(f, byHand)).toBeNull();
    expect(fixSigns("gets missed", byHand, f).undo).toEqual([byHand]);
  });
});
