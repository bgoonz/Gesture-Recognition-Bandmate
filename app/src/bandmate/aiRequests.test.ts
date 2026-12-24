// Requests that go through the AI, with the real app: only the network is a stand-in.
import { describe, expect, it, vi } from "vitest";
import { talkToApp } from "./talkToApp";

type Calls = [name: string, args: object][];

/** The app, and an AI that answers when told to. */
function withAI(options?: Parameters<typeof talkToApp>[0]) {
  const t = talkToApp(options);
  t.app.assistant.minGapMs = 0;
  let answer: (calls: Calls) => void = () => {};
  vi.stubGlobal("fetch", (url: unknown) =>
    new Promise((resolve) => {
      if (!String(url).includes("openrouter")) return;
      answer = (calls) => {
        const tool_calls = calls.map(([name, args], i) => ({ id: String(i), type: "function", function: { name, arguments: JSON.stringify(args) } }));
        resolve(new Response(JSON.stringify({ choices: [{ message: { role: "assistant", content: null, tool_calls } }] })));
      };
    }));
  const settle = () => vi.advanceTimersByTimeAsync(5);
  return {
    ...t,
    /** Asks for something only the AI understands. `meanwhile` happens while it thinks. */
    async ai(calls: Calls, meanwhile = () => {}): Promise<string> {
      t.app.ask("something unusual", "voice");
      await settle();
      meanwhile();
      answer(calls);
      await settle();
      return t.state().caption?.text ?? "";
    },
  };
}

const LOUDER: Calls[number] = ["set_knob", { knob: "Intensity", change: 25 }];
const FUNKY: Calls[number] = ["play_part", { kind: "drums", name: "funky drums", code: 's("bd ~ sd ~")' }];

describe("a request happens completely or not at all", () => {
  it.each<[string, Calls, RegExp]>([
    ["what is added last is nothing a sign can do", [LOUDER, ["assign_sign", { sign: "Sign 1", action: "last_change" }]], /haven't added anything/],
    ["a part Kazoo wrote can't change by instrument", [LOUDER, FUNKY, ["change_drums", { add: ["cowbell"] }]], /was written as a whole/],
    ["the rest would happen in Play, where it isn't allowed", [LOUDER, ["set_mode", { mode: "play" }], ["rename_sign", { sign: "Sign 1", name: "Verse" }]], /while you play/],
    ["a setting is only for Train", [LOUDER, ["set_mode", { mode: "play" }], ["change_setting", { setting: "ai_model", value: "anthropic/claude-haiku-5.5" }]], /while you play/],
  ])("%s", async (_, calls, why) => {
    const t = withAI();
    const reply = await t.ai(calls);
    expect(reply).toMatch(/^I can't do that/);
    expect(reply).toMatch(why);
    expect(t.app.macroVals[0]).toBe(64);
    expect(t.state().mode).toBe("train");
    expect(t.app.player.parts()).toEqual([]);
  });

  it("an instrument can join drums that an earlier part of the request starts", async () => {
    const t = withAI();
    await t.ai([FUNKY]);
    expect(await t.ai([["change_drums", { add: ["cowbell"] }]])).toMatch(/^I can't do that: .*written as a whole/);
    await t.ai([["drum_beat", { instruments: ["kick"] }], ["change_drums", { add: ["cowbell"] }]]);
    expect(t.app.player.parts()[0].kit).toContain("cowbell");
  });
});

describe("what the player does while the AI thinks", () => {
  it("is kept by undo", async () => {
    const t = withAI();
    await t.ai([LOUDER], () => t.app.runIntent({ type: "DRONE_TOGGLE" }, "sign"));
    expect(t.app.macroVals[0]).toBe(89);
    await t.say("undo");
    expect(t.app.macroVals[0]).toBe(64);
    expect(t.app.droneOn).toBe(true);
  });

  it("isn't something Kazoo did, when the request comes to nothing", async () => {
    const t = withAI();
    await t.ai([["launch_scene", { scene: 12 }]], () => t.app.runIntent({ type: "DRONE_TOGGLE" }, "sign"));
    expect(await t.say("undo")).toBe("nothing to undo");
    expect(t.app.droneOn).toBe(true);
  });
});

describe("the Stop sign, while the AI thinks", () => {
  const stopSign = (t: ReturnType<typeof withAI>) => () => t.app.runIntent({ type: "PAUSE" }, "sign");

  it("pauses, and what the AI wrote doesn't start any more", async () => {
    const t = withAI();
    t.app.runIntent({ type: "DRONE_TOGGLE" }, "sign");
    expect(await t.ai([FUNKY], stopSign(t))).toMatch(/^Paused/);
    expect(t.app.player.parts()).toEqual([]);
    expect(t.app.droneOn).toBe(false);
    expect(await t.say("carry on")).toBe("carrying on");
    expect(t.app.droneOn).toBe(true);
  });

  it("cancels it when nothing is playing yet, too", async () => {
    const t = withAI();
    expect(await t.ai([FUNKY], stopSign(t))).toBe("Cancelled.");
    expect(t.app.player.parts()).toEqual([]);
  });

  it("cancels a request that is still waiting its turn", async () => {
    const t = withAI();
    t.app.runIntent({ type: "DRONE_TOGGLE" }, "sign");
    await t.ai([LOUDER]);
    t.app.assistant.minGapMs = 60_000;
    const { calls } = t.app.assistant;
    t.app.ask("something unusual again", "voice");
    stopSign(t)();
    await vi.advanceTimersByTimeAsync(200_000);
    expect(t.app.assistant.calls).toBe(calls);
  });
});

describe("a modifier, asked for through the AI", () => {
  const REMOVE: Calls[number] = ["remove_modifier", { sign: "Sign 2" }];
  const withModifier = () => {
    const t = withAI();
    const sign = () => t.app.signs.find((s) => s.name === "Sign 2")!;
    t.app.addModifier(sign().id);
    return { ...t, modifiers: () => sign().modifiers!, record: () => t.app.updateModifier(sign().id, sign().modifiers![0].id, { takes: [{ hand: "Right", frames: Array.from({ length: 12 }, (_, i) => ({ t: i * 33, x: 0.5, y: 0.5, roll: i * 0.1, palm: 0.2, tips: [1, 2, 2, 2, 2] })) }] }) };
  };

  it("is removed while it has no recording", async () => {
    const t = withModifier();
    expect(await t.ai([REMOVE])).toMatch(/^Sign 2 no longer has the modifier/);
    expect(t.modifiers()).toEqual([]);
  });

  it("stays, with the rest of the request undone, once it has one", async () => {
    const t = withModifier();
    t.record();
    expect(await t.ai([LOUDER, REMOVE])).toMatch(/^I can't do that: .* has a recording\. Remove it by hand, in Train\.$/);
    expect(t.modifiers()).toHaveLength(1);
    expect(t.app.macroVals[0]).toBe(64);
  });
});
