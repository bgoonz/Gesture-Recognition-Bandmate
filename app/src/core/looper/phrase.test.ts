import { describe, expect, it } from "vitest";
import { takePhrase, type Phrase, type Played, type Taking } from "./phrase";

/** Chords by scale degree at positions in beats, 4/4; null is silence. */
const play = (...at: [pos: number, degree: number | null][]): Played[] => at.map(([pos, degree]) => ({ pos, chord: degree === null ? null : { degree }, voicing: [] }));
const oneEach = (...degrees: number[]) => play(...degrees.map((d, i): [number, number] => [i * 4, d]));
const take = (history: Played[], end: number, more: Partial<Taking> = {}) => takePhrase(history, { end, beatsPerBar: 4, since: -Infinity, ...more });
/** "4: 1 2 3 4" is four bars; "1.2:-" is silence from bar 1 beat 2. */
const show = (p: Phrase | null) => p && `${p.bars}${p.startBar ? `>${p.startBar}` : ""}: ${p.steps.map((s) => `${s.bar}.${s.beat}:${s.chord ? (s.chord as { degree: number }).degree : "-"}`).join(" ")}`;

describe("how long the phrase is", () => {
  it("four chords, a bar each", () => expect(show(take(oneEach(1, 5, 6, 4), 16))).toBe("4: 0.0:1 1.0:5 2.0:6 3.0:4"));
  it("the sign came a bar late: still four bars", () => expect(show(take(oneEach(1, 5, 6, 4), 20))).toBe("4: 0.0:1 1.0:5 2.0:6 3.0:4"));
  it("three chords in three bars are three bars", () => expect(show(take(oneEach(1, 4, 5), 12))).toBe("3: 0.0:1 1.0:4 2.0:5"));
  it("three chords, the last held twice as long, are four", () => expect(show(take(oneEach(1, 4, 5), 16))).toBe("4: 0.0:1 1.0:4 2.0:5"));
  it("round and round is once round, and carries on where the playing is", () => {
    expect(show(take(oneEach(1, 5, 6, 4, 1, 5, 6, 4), 32))).toBe("4: 0.0:1 1.0:5 2.0:6 3.0:4");
    expect(show(take(oneEach(1, 5, 6, 4, 1, 5, 6, 4, 1, 5), 40))).toBe("4>2: 0.0:1 1.0:5 2.0:6 3.0:4");
  });
  it("a number of bars that is asked for wins", () => {
    expect(show(take(oneEach(1, 5, 6, 4), 16, { bars: 2 }))).toBe("2: 0.0:6 1.0:4");
    expect(show(take(play([0, 1]), 16, { bars: 2 }))).toBe("2: 0.0:1"); // it was still ringing
  });
  it("never more than 16 bars: the last ones", () => {
    const p = take(oneEach(...Array.from({ length: 20 }, (_, i) => i)), 80)!;
    expect(p.bars).toBe(16);
    expect(p.steps[0].chord).toEqual({ degree: 4 });
  });
});

describe("where it starts and ends", () => {
  it("after a bar of silence something new begins", () => {
    expect(show(take(play([0, 1], [4, null], [8, 2], [12, 3]), 16))).toBe("2: 0.0:2 1.0:3");
    expect(show(take(play([0, 1], [2, null], [4, 2]), 8))).toBe("2: 0.0:1 0.2:- 1.0:2");
  });
  it("keeps the silence after the last chord", () => {
    expect(show(take(play([2, 1], [5, null]), 8))).toBe("2: 0.2:1 1.1:-");
  });
  it("a hand that is a little late or early still makes four bars, without a gap", () => {
    expect(show(take(play([0.5, 1], [5, 5], [8.5, 6], [13, 4]), 16))).toBe("4: 0.0.5:1 1.1:5 2.0.5:6 3.1:4");
    expect(show(take(play([3.5, 1], [7.5, 5], [11.5, 6], [15.5, 4]), 20))).toBe("4: 0.3.5:1 1.3.5:5 2.3.5:6 3.3.5:4");
    expect(take(play([0.5, 1], [4, 5], [8, 1], [12.5, 5]), 16)!.bars).toBe(2);
  });
  it("silence while deciding is not part of it", () => {
    expect(show(take(play([0, 1], [4, 5], [8, null]), 24))).toBe("2: 0.0:1 1.0:5");
  });
  it("what is in the loop already isn't new", () => {
    expect(take(oneEach(1, 5), 16, { since: 8 })).toBeNull();
    expect(show(take(oneEach(1, 5, 6), 12, { since: 8 }))).toBe("1: 0.0:6");
    expect(take([], 16)).toBeNull();
    expect(take([], 16, { bars: 4 })).toBeNull();
  });
  it("a chord for the next bar isn't part of it", () => expect(show(take(oneEach(1, 5, 6), 8))).toBe("2: 0.0:1 1.0:5"));
  it("two chords at once: the later one", () => expect(show(take(play([0, 1], [0, 2]), 4))).toBe("1: 0.0:2"));
  it("works in 5/8", () => expect(show(take(play([0, 1], [2.5, 2], [4, 3]), 5, { beatsPerBar: 2.5 }))).toBe("2: 0.0:1 1.0:2 1.1.5:3"));
});

describe("another layer", () => {
  const base = { bars: 4, origin: 0 };
  it("comes back over the bars it was played over", () => {
    expect(show(take(play([24, 2], [26, null]), 28, { base }))).toBe("4: 2.0:2 2.2:-");
    expect(show(take(play([24, 2]), 28, { base }))).toBe("4: 2.0:2 3.0:-"); // held until the sign
  });
  it("goes round the end of the loop", () => expect(show(take(play([28, 2], [32, 3]), 36, { base }))).toBe("4: 0.0:3 1.0:- 3.0:2"));
  it("is twice as long when it needs to be", () => {
    const p = take(play([16, 2], [36, 3]), 40, { base })!;
    expect(show(p)).toBe("8: 1.0:3 2.0:- 4.0:2");
  });
  it("is never longer than fits: the last of it", () => expect(take(oneEach(...Array.from({ length: 20 }, (_, i) => i)), 80, { base })!.bars).toBe(16));
});
