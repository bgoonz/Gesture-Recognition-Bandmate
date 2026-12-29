import { describe, expect, it } from "vitest";
import { changeNotes, exactChord, exactScale } from "./exactChord";

const name = (...notes: number[]) => exactChord({ notes }).name;

describe("what the notes are called", () => {
  it.each([
    [[60, 64, 67], "C"], [[64, 67, 72], "C/E"], [[57, 60, 64, 67], "Am7"], [[60, 64, 67, 69], "C6"], [[62, 65, 69, 72, 76], "Dm9"],
    [[54, 62, 69], "D/F#"], [[60, 67], "C(5)"], [[60], "C4"], [[60, 72], "C4"], [[60, 61, 62], "C C# D"], [[60, 64, 70], "C7"],
  ])("%j is %s", (notes, expected) => expect(name(...notes)).toBe(expected));
});

it("a modifier moves only the notes it is about", () => {
  const e = { notes: [52, 60, 67, 74], bass: 7 }; // C/E with a D on top
  expect(changeNotes(e, "minor")).toEqual({ notes: [51, 60, 67, 74], bass: 7 });
  expect(changeNotes(changeNotes(e, "swap"), "swap")).toEqual(e);
  expect(changeNotes({ notes: [60, 64, 67] }, "seventh").notes).toEqual([60, 64, 67, 70]);
  expect(changeNotes({ notes: [60, 64, 67] }, "diminished").notes).toEqual([60, 63, 66]);
});

it("written parts stay on the chord's own notes", () => {
  const scale = (...notes: number[]) => [0, 2, 4, 6, 7].map((n) => exactScale(exactChord({ notes }), n));
  expect(scale(60, 64, 67, 70)).toEqual([0, 4, 7, 10, 12]);
  expect(scale(60, 63, 66)).toEqual([0, 3, 6, 10, 12]);
});
