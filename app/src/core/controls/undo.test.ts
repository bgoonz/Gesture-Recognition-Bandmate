import { describe, expect, it } from "vitest";
import type { Settings } from "../settings";
import { fakeApp } from "./fakeApp";
import { run } from "./gate";
import type { Command } from "./types";
import { putBack, record, type Undoable } from "./undo";

/** Do the commands one by one as one request, change some things by hand, then undo. */
function undoAfter(commands: Command[], byHand: Partial<Settings> = {}, start: Partial<Settings> = {}) {
  const app = fakeApp(start);
  const undoables: Undoable[] = [];
  for (const c of commands) {
    const before = app.settings;
    record(undoables, run([c], "voice", app).changes, before);
  }
  app.update(byHand);
  const { patch, reply } = putBack(undoables, app.settings);
  app.update(patch);
  return { settings: app.settings, reply };
}

describe("undo of a settings command", () => {
  it("puts back only what the command changed", () => {
    const { settings, reply } = undoAfter([{ do: "set", control: "metronome", value: true }], { bpm: 140, sevenths: true });
    expect(settings).toMatchObject({ metro: false, bpm: 140, sevenths: true });
    expect(reply).toBe("Metronome back to off");
  });

  it("leaves the same control alone when it was changed by hand since", () => {
    const { settings, reply } = undoAfter([{ do: "set", control: "tempo", value: 120 }, { do: "set", control: "metronome", value: true }], { bpm: 130 });
    expect(settings).toMatchObject({ bpm: 130, metro: false });
    expect(reply).toBe("Tempo is 130, changed since, so left alone; Metronome back to off");
  });

  it("goes back to the first value when one request changed it twice", () => {
    expect(undoAfter([{ do: "set", control: "tempo", value: 120 }, { do: "nudge", control: "tempo", by: 6 }]).settings.bpm).toBe(90);
  });

  it("puts back a sound setup that was made by hand", () => {
    const custom = { midiOut: "Old bus", clockIn: "", mute: false };
    expect(undoAfter([{ do: "set", control: "sound_source", value: "computer" }], {}, custom).settings).toMatchObject(custom);
  });
});
