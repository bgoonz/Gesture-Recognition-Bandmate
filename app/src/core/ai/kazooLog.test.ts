import { describe, expect, it } from "vitest";
import { exchanges, type KazooLogKind } from "./kazooLog";

const log = (...lines: [KazooLogKind, string][]) => lines.map(([kind, text], id) => ({ id, t: "12:00:00", kind, text })).reverse();

describe("Kazoo's log as a chat", () => {
  it("puts answers, code and errors under the request they belong to, newest first", () => {
    const x = exchanges(log(
      ["heard", "Kazoo, a funky beat"], ["command", "a funky beat"], ["route", "asking the AI"],
      ["code", 's("bdd")'], ["error", "no sound called bdd"], ["code", 's("bd sd")'], ["tool", "play_part"],
      ["reply", "Here it comes."], ["confirm", "✓ funky beat now playing"],
      ["heard", "Kazoo, louder"], ["command", "louder"], ["reply", "louder"],
    ));
    expect(x.map((e) => e.asked)).toEqual(["louder", "a funky beat"]);
    expect(x[1].answers.map((e) => e.text)).toEqual(["Here it comes.", "✓ funky beat now playing"]);
    expect(x[1].code.length).toBe(2);
    expect(x[1].errors.map((e) => e.text)).toEqual(["no sound called bdd"]);
    expect(x[1].steps.map((e) => e.kind)).toEqual(["heard", "route", "tool"]);
    expect(x[0].steps.map((e) => e.text)).toEqual(["Kazoo, louder"]);
  });

  it("keeps talk that wasn't for Kazoo out of the chat", () => {
    const [talk, asked] = exchanges(log(["command", "louder"], ["reply", "louder"], ["heard", "nice one"], ["heard", "again?"]));
    expect(talk.asked).toBeNull();
    expect(talk.steps.length).toBe(2);
    expect(asked.steps).toEqual([]);
  });
});
