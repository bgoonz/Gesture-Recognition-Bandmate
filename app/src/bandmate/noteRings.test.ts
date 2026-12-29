// A note sent ahead for the next bar can't be taken back, so whatever ends it has to arrive after it.
import { afterEach, describe, expect, it, vi } from "vitest";
import { NoteLedger } from "../core/midi/noteLedger";
import { talkToApp } from "./talkToApp";

function band(quant: "bar" | "none") {
  const { app } = talkToApp({ mode: "play", settings: { quant, bpm: 120 } });
  const ledger = new NoteLedger(() => performance.now());
  vi.spyOn(app.synth, "send").mockImplementation((bytes: number[], at?: number) => ledger.send(bytes, at));
  app.internalClock.start();
  setInterval(() => app.scheduler.tick(), 10); // its worker, which Node hasn't got
  return { app, ledger };
}
const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms);

afterEach(() => vi.clearAllTimers());

describe("just before the bar, with the next chord already on its way", () => {
  it.each([20, 60, 120])("the Stop sign %i ms before it leaves nothing ringing", async (before) => {
    const { app, ledger } = band("bar");
    await pass(500);
    app.runIntent({ type: "SET_CHORD", degree: 0 }, "test");
    await pass(1500 - before);
    expect(app.engine.currentChord).not.toBeNull(); // it has been handed over already
    app.runIntent({ type: "PAUSE" }, "test");
    await pass(3000);
    expect(ledger.sounding()).toEqual([]);
  });

  it.each([20, 60, 120])("a chord change %i ms before it leaves only the new chord", async (before) => {
    const { app, ledger } = band("bar");
    app.runIntent({ type: "PROGRESSION_TOGGLE", progression: [{ degree: 0, bars: 1 }, { degree: 4, bars: 1 }] }, "test");
    await pass(4000 - before);
    app.updateSettings({ quant: "none" });
    app.runIntent({ type: "SET_CHORD", degree: 1 }, "test");
    await pass(3000);
    const { held } = app.engine;
    expect(ledger.sounding().map((n) => n.note).sort()).toEqual([...held.pad, ...held.keys, ...held.bass].sort());
  });
});
