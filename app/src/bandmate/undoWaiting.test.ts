// "Undo" straight after asking Kazoo for a chord, while the chord still waits for the next bar.
import { afterEach, describe, expect, it, vi } from "vitest";
import { NOTE_ON } from "../core/midi/contract";
import { talkToApp } from "./talkToApp";

function onTheBar() {
  const t = talkToApp({ mode: "play", settings: { quant: "bar", bpm: 120, tonic: "C", mode: "major" } });
  const sent: number[][] = [];
  vi.spyOn(t.app.synth, "send").mockImplementation((bytes: number[]) => void sent.push(bytes));
  t.app.internalClock.start();
  setInterval(() => t.app.scheduler.tick(), 10); // its worker, which Node hasn't got
  return { ...t, notesOn: () => sent.filter((b) => (b[0] & 0xf0) === NOTE_ON).length, name: () => t.app.engine.currentChord?.name ?? "none" };
}
const bar = () => vi.advanceTimersByTimeAsync(2100);

afterEach(() => vi.clearAllTimers());

describe("undo while the chord waits for the bar", () => {
  it("keeps the chord from sounding when nothing was playing", async () => {
    const t = onTheBar();
    await t.say("go to the four chord");
    expect(await t.say("undo")).toBe("the music is back the way it was");
    await bar();
    expect(t.name()).toBe("none");
    expect(t.notesOn()).toBe(0); // not even for a moment
    expect(t.app.playing()).toBeNull();
  });

  it("stays on the chord that is sounding, without playing it again", async () => {
    const t = onTheBar();
    t.app.runIntent({ type: "SET_CHORD", degree: 0 }, "Sign 1");
    await bar();
    const before = t.notesOn();
    await t.say("go to the four chord");
    await t.say("undo");
    await bar();
    expect(t.name()).toBe("C");
    expect(t.notesOn()).toBe(before);
    expect(t.app.playing()?.chord).toMatchObject({ degree: 0 });
  });

  it("goes back to a chord signed just before, which was waiting too", async () => {
    const t = onTheBar();
    t.app.runIntent({ type: "SET_CHORD", degree: 4 }, "Sign 5");
    await t.say("go to the four chord");
    await t.say("undo");
    await bar();
    expect(t.name()).toBe("G");
  });

  it("undoes the chord, not the command before it", async () => {
    const t = onTheBar();
    await t.say("tempo 100");
    await t.say("go to the four chord");
    await t.say("undo");
    expect(t.app.settings.bpm).toBe(100);
    expect(await t.say("undo")).toBe("Tempo back to 120");
  });

  it("keeps a chord that was being turned off", async () => {
    const t = onTheBar();
    t.app.runIntent({ type: "SET_CHORD", degree: 0 }, "Sign 1");
    await bar();
    await t.say("chords off");
    await t.say("undo");
    await bar();
    expect(t.name()).toBe("C");
  });

  it("goes back to the loop the chord took over from", async () => {
    const t = onTheBar();
    await t.say("play a one four five");
    await bar();
    await t.say("go to the two chord");
    await t.say("undo");
    await bar();
    expect(t.app.progression.current).toHaveLength(3);
    expect(t.name()).toBe("C");
  });

  it("still works once the chord has landed", async () => {
    const t = onTheBar();
    await t.say("go to the four chord");
    await bar();
    expect(t.name()).toBe("F");
    await t.say("undo");
    await bar();
    expect(t.name()).toBe("none");
  });
});
