import { describe, expect, it } from "vitest";
import { Assistant, type ChatMessage } from "./assistant";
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
  ])("%s -> %s", (text, tool) => expect(localRoute(text)?.[0].name).toBe(tool));

  it("leaves the rest to the AI", () => {
    expect(localRoute("make tilt control space")).toBeNull();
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
      hasKey: () => true,
      model: () => "m",
      execute: (n, args) => {
        ran.push(`${n}:${JSON.stringify(args)}`);
        return "ok";
      },
      state: () => ({}),
      onEvent: () => {},
      wait: async () => {},
    });
    expect(await a.ask("make tilt control space")).toBe("Tilt now controls Space.");
    expect(ran).toEqual(['change_setting:{"setting":"tilt_knob","value":"Space"}']);
  });

  it("asks instead of guessing when the sentence breaks off", async () => {
    let calls = 0;
    const a = new Assistant({ complete: async () => (calls++, { role: "assistant", content: "" }), hasKey: () => true, model: () => "m", execute: () => "", state: () => ({}), onEvent: () => {} });
    expect(await a.ask("can you play")).toMatch(/only heard "can you play"/);
    expect(calls).toBe(0);
  });

  it("asks for a key when the AI is needed and none is set", async () => {
    const a = new Assistant({ complete: async () => ({ role: "assistant", content: "" }), hasKey: () => false, model: () => "m", execute: () => "", state: () => ({}), onEvent: () => {} });
    expect(await a.ask("something unusual")).toMatch(/OpenRouter key/);
  });
});
