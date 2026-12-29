import { expect, it } from "vitest";
import { SharedNotes } from "./sharedNotes";

function setup() {
  const sent: string[] = [];
  const s = new SharedNotes({ send: ([status, n], at) => void sent.push(`${status >> 4 === 9 ? "on" : status >> 4 === 8 ? "off" : "cc"} ${n}@${at ?? "now"}`) }, () => 0);
  return { sent, on: (n: number, at?: number) => s.send([0x90, n, 90], at), off: (n: number, at?: number) => s.send([0x80, n, 0], at), panic: () => s.send([0xb0, 123, 0]) };
}

it("ends a note when the last one lets go", () => {
  const { sent, on, off } = setup();
  on(60, 10);
  on(60, 20);
  off(60, 30);
  off(60, 40);
  expect(sent).toEqual(["on 60@10", "off 60@20", "on 60@20", "off 60@40"]);
});

it("a new note isn't cut short by a note-off that is still on its way", () => {
  const { sent, on, off } = setup();
  on(60);
  off(60, 100);
  on(60, 50);
  expect(sent).toEqual(["on 60@now", "off 60@100", "on 60@100"]);
});

it("starts afresh after a panic", () => {
  const { sent, on, off, panic } = setup();
  on(60);
  on(60);
  panic();
  on(60, 5);
  off(60, 6);
  expect(sent.slice(-3)).toEqual(["cc 123@now", "on 60@5", "off 60@6"]);
});
