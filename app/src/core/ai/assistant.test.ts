import { describe, expect, it } from "vitest";
import { Assistant, type ChatMessage } from "./assistant";
import { asTools, fakeTalk } from "./fakeTalk";
import { localRoute } from "./router";

describe("localRoute", () => {
  it.each([
    ["Stop", "stop_all"],
    ["bring in the congas", "rhythm"],
    ["go to the four chord", "set_chord"],
    ["louder", "set_knob"],
    ["tempo 110", "set_tempo"],
    ["drone on", "drone"],
    ["scene 3", "launch_scene"],
  ])("%s -> %s", (text, tool) => expect(asTools(localRoute(text))?.[0].name).toBe(tool));

  it("leaves the rest to the AI", () => {
    expect(localRoute("make tilt do something wild")).toBeNull();
  });
});

describe("Assistant", () => {
  it("runs the AI's tool calls, then replies", async () => {
    const replies: ChatMessage[] = [
      { role: "assistant", content: null, tool_calls: [{ id: "1", type: "function", function: { name: "change_setting", arguments: '{"setting":"tilt_knob","value":"Space"}' } }] },
      { role: "assistant", content: "Tilt now controls Space." },
    ];
    const ran: string[] = [];
    const a = new Assistant({
      complete: async () => replies.shift()!,
      conversation: fakeTalk().conversation, hasKey: () => true,
      model: () => "m",
      execute: (n, args) => {
        ran.push(`${n}:${JSON.stringify(args)}`);
        return "ok";
      },
      state: () => ({}),
      onEvent: () => {},
      wait: async () => {},
    });
    expect(await a.ask("have tilt do the space thing")).toBe("Tilt now controls Space.");
    expect(ran).toEqual(['change_setting:{"setting":"tilt_knob","value":"Space"}']);
  });

  it("asks instead of guessing when the sentence breaks off", async () => {
    let calls = 0;
    const a = new Assistant({ complete: async () => (calls++, { role: "assistant", content: "" }), conversation: fakeTalk().conversation, hasKey: () => true, model: () => "m", execute: () => "", state: () => ({}), onEvent: () => {} });
    expect(await a.ask("can you play")).toMatch(/only heard "can you play"/);
    expect(calls).toBe(0);
  });

  it("asks for a key when the AI is needed and none is set", async () => {
    const a = new Assistant({ complete: async () => ({ role: "assistant", content: "" }), conversation: fakeTalk().conversation, hasKey: () => false, model: () => "m", execute: () => "", state: () => ({}), onEvent: () => {} });
    expect(await a.ask("something unusual")).toMatch(/OpenRouter key/);
  });

  it("marks an AI reply that comes after something newer was asked, so it can't cover the newer answer", async () => {
    let answerAI: (m: ChatMessage) => void = () => {};
    const said: [string, boolean][] = [];
    const a = new Assistant({
      complete: () => new Promise((r) => (answerAI = r)),
      conversation: fakeTalk().conversation, hasKey: () => true,
      model: () => "m",
      execute: () => "kept",
      state: () => ({}),
      onEvent: (e) => e.kind === "assistant" && said.push([e.request, e.late]),
    });
    const slow = a.ask("have tilt do the space thing");
    await a.ask("keep this");
    answerAI({ role: "assistant", content: "Done." });
    await slow;
    expect(said).toEqual([["keep this", false], ["have tilt do the space thing", true]]);
  });

  it("tells the AI about what was handled without it", async () => {
    let told: ChatMessage[] = [];
    const a = new Assistant({
      complete: async ({ messages }) => ((told = [...messages]), { role: "assistant", content: "OK." }),
      conversation: fakeTalk().conversation, hasKey: () => true, model: () => "m", execute: () => "Metronome on", state: () => ({}), onEvent: () => {}, wait: async () => {},
    });
    await a.ask("metronome on");
    await a.ask("something unusual");
    expect(told.slice(1).map((m) => m.content)).toEqual(["metronome on", "Metronome on", "something unusual"]);
  });

  it("says it can't, with the nearest thing it can do, when there is no AI", async () => {
    const a = new Assistant({ complete: async () => ({ role: "assistant", content: "" }), conversation: fakeTalk().conversation, hasKey: () => false, model: () => "m", execute: () => "", state: () => ({}), onEvent: () => {} });
    expect(await a.ask("blah congas blah")).toBe('I can\'t do that. Did you mean "bring in the congas"?');
  });

  it("says it can't, and why, when a command it understood by itself fails", async () => {
    const a = new Assistant({ complete: async () => ({ role: "assistant", content: "" }), conversation: fakeTalk().conversation, hasKey: () => false, model: () => "m", state: () => ({}), onEvent: () => {},
      execute: () => {
        throw new Error("no sign set called jazz; you have Main");
      } });
    expect(await a.ask("use the jazz signs")).toBe("I can't do that: no sign set called jazz; you have Main.");
  });

  const toolCall = (name: string, args: string): ChatMessage => ({ role: "assistant", content: null, tool_calls: [{ id: "1", type: "function", function: { name, arguments: args } }] });

  it.each([
    ["broken JSON", "drop_out", '{"bars": '],
    ["something other than an object", "drop_out", "[4]"],
    ["no arguments, which would silence the band", "drop_out", "{}"],
    ["nothing at all", "fade_out", ""],
    ["no layer", "stop_part", "{}"],
    ["no value", "change_setting", '{"setting":"metronome"}'],
    ["none of its choices", "set_tempo", "{}"],
  ])("refuses a call with %s", async (_, name, args) => {
    const ran: string[] = [];
    const told: (string | null)[] = [];
    const replies = [toolCall(name, args), { role: "assistant", content: "That didn't work." } as ChatMessage];
    const a = new Assistant({
      complete: async ({ messages }) => (told.push(messages.at(-1)!.content), replies.shift()!),
      conversation: fakeTalk().conversation, hasKey: () => true, model: () => "m", state: () => ({}), onEvent: () => {}, wait: async () => {},
      execute: (n) => (ran.push(n), "ok"),
    });
    await a.ask("something unusual");
    expect(ran).toEqual([]);
    expect(told[1]).toMatch(/^error: .*nothing was done$/);
  });

  it("runs a call that needs no arguments", async () => {
    const ran: string[] = [];
    const replies = [toolCall("come_back", ""), { role: "assistant", content: "Back in." } as ChatMessage];
    const a = new Assistant({
      complete: async () => replies.shift()!,
      conversation: fakeTalk().conversation, hasKey: () => true, model: () => "m", state: () => ({}), onEvent: () => {}, wait: async () => {},
      execute: (n, _, run) => (ran.push(`${n} by ${run.source}`), "ok"),
    });
    await a.ask("something unusual");
    expect(ran).toEqual(["come_back by ai"]);
  });
});
