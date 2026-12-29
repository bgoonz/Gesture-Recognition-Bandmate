import { expect, it } from "vitest";
import { NoteOrder } from "./noteOrder";

it("sends a note-off after the note it ends, when that note is still on its way", () => {
  const order = new NoteOrder(() => 1000);
  expect(order.time([0x90, 60, 90], 1100)).toBe(1100);
  expect(order.time([0x80, 60, 0])).toBe(1105);
  expect(order.time([0x90, 60, 90])).toBe(1110); // and the same note again after that
});

it("leaves everything else as it was asked for", () => {
  let t = 1000;
  const order = new NoteOrder(() => t);
  order.time([0x90, 60, 90], 1100);
  expect(order.time([0x90, 64, 90])).toBeUndefined(); // another note
  expect(order.time([0x81, 60, 0])).toBeUndefined(); // another channel
  expect(order.time([0xb0, 123, 0])).toBeUndefined(); // All Notes Off
  expect(order.time([0x80, 60, 0], 1100)).toBe(1100); // the same time keeps its order
  t = 1200;
  expect(order.time([0x80, 60, 0])).toBeUndefined(); // it has sounded by now
});
