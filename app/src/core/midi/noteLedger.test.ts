import { expect, it } from "vitest";
import { StuckNotes } from "../health/notes";
import { NoteLedger } from "./noteLedger";

const at = (t0 = 0) => {
  const c = { t: t0 };
  return { c, ledger: new NoteLedger(() => c.t) };
};

it("follows notes by when they sound, not when they were sent", () => {
  const { c, ledger } = at();
  ledger.send([0x90, 60, 90], 100);
  ledger.send([0x80, 60, 0], 200);
  expect(ledger.sounding()).toEqual([]);
  c.t = 150;
  expect(ledger.sounding()).toEqual([{ channel: 0, note: 60, since: 100 }]);
  c.t = 200;
  expect(ledger.sounding()).toEqual([]);
});

it("sees that a note sent ahead of a panic still starts after it", () => {
  const { c, ledger } = at();
  ledger.send([0x99, 38, 90], 100);
  ledger.send([0xb9, 123, 0]);
  c.t = 120;
  expect(ledger.sounding()).toHaveLength(1);
  ledger.send([0xb9, 123, 0]);
  expect(ledger.sounding()).toEqual([]);
});

it("ends a note on its own channel only, also when it is sent as a note-on without loudness", () => {
  const { ledger } = at();
  ledger.send([0x90, 60, 90]);
  ledger.send([0x91, 60, 90]);
  ledger.send([0x90, 60, 0]);
  expect(ledger.sounding().map((n) => n.channel)).toEqual([1]);
  expect(ledger.started).toBe(2);
});

it("calls a note stuck when the app no longer holds it, or a pattern's note goes on and on", () => {
  const stuck = new StuckNotes();
  const chord = { channel: 0, note: 60, since: 0 };
  const shaker = { channel: 9, note: 70, since: 0 };
  expect(stuck.check([chord, shaker], { 0: [60] }, 1000)).toEqual([]);
  expect(stuck.check([chord, shaker], { 0: [] }, 2000)).toEqual([]); // its note-off may still be on the way
  expect(stuck.check([chord, shaker], { 0: [] }, 3000)).toEqual([chord]);
  stuck.check([shaker], {}, 31_000);
  expect(stuck.check([shaker], {}, 32_000)).toEqual([shaker]);
});
