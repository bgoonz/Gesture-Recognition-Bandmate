import { describe, expect, it, vi } from "vitest";
import { Assistant, type AssistantEvent, type ChatMessage, type Complete } from "./assistant";
import type { ControlContext } from "../controls/types";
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
  const toolCall = (name: string, args: string) => ({ id: "1", type: "function" as const, function: { name, arguments: args } });
  const calling = (...tool_calls: ReturnType<typeof toolCall>[]): ChatMessage => ({ role: "assistant", content: null, tool_calls });

  /** An assistant whose AI is `complete`, and what it did and reported. */
  function withAI(complete: Complete, check: ControlContext["check"] = () => null) {
    const ran: string[] = [];
    const events: AssistantEvent[] = [];
    const a = new Assistant({
      complete, conversation: fakeTalk({}, { check }).conversation, hasKey: () => true, model: () => "m", state: () => ({}), onEvent: (e) => events.push(e), wait: async () => {},
      execute: (name, args, run) => {
        ran.push(`${name}:${JSON.stringify(args)} by ${run.source}`);
        return `did ${name}`;
      },
    });
    return { a, ran, events };
  }

  it("asks the AI once, does what it says and words the reply itself", async () => {
    let asked = 0;
    const { a, ran } = withAI(async () => (asked++, { ...calling(toolCall("change_setting", '{"setting":"tilt_knob","value":"Space"}'), toolCall("drone", '{"on":true}')), content: "All done!" }));
    expect(await a.ask("have tilt do the space thing")).toBe("did change_setting; did drone");
    expect(ran).toEqual(['change_setting:{"setting":"tilt_knob","value":"Space"} by ai', 'drone:{"on":true} by ai']);
    expect(asked).toBe(1);
  });

  it("shows a question or refusal of the AI in its own words", async () => {
    const { a, ran } = withAI(async () => ({ role: "assistant", content: " Which chords? " }));
    expect(await a.ask("something unusual")).toBe("Which chords?");
    expect(ran).toEqual([]);
  });

  it("says it didn't get that when the AI says nothing", async () => {
    expect(await withAI(async () => ({ role: "assistant", content: "" })).a.ask("something unusual")).toBe("Didn't get that.");
  });

  it("gives up after 2.5 seconds, and ignores an answer that comes later", async () => {
    vi.useFakeTimers();
    try {
      let answerAI: (m: ChatMessage) => void = () => {};
      let signal: AbortSignal | undefined;
      const { a, ran } = withAI((req) => ((signal = req.signal), new Promise((r) => (answerAI = r))));
      let reply = "";
      const asked = a.ask("something unusual").then((r) => (reply = r));
      await vi.advanceTimersByTimeAsync(2499);
      expect(reply).toBe("");
      await vi.advanceTimersByTimeAsync(1);
      await asked;
      expect(reply).toBe("Didn't get that.");
      expect(signal?.aborted).toBe(true);
      answerAI(calling(toolCall("drone", '{"on":true}')));
      await vi.runAllTimersAsync();
      expect(ran).toEqual([]);
    } finally {
      vi.useRealTimers();
    }
  });

  describe("music the AI has to write", () => {
    const part = (code: string) => calling(toolCall("play_part", JSON.stringify({ kind: "bass", name: "funk bass", code })));

    it("gets 12 seconds, and says at once what it is writing", async () => {
      vi.useFakeTimers();
      try {
        const { a, ran, events } = withAI(() => new Promise((r) => setTimeout(() => r(part('n("0")')), 11_000)));
        const reply = a.ask("write a funky bass line");
        expect(events).toContainEqual({ kind: "writing", text: "Writing a bass line…" });
        await vi.advanceTimersByTimeAsync(11_000);
        expect(await reply).toBe("did play_part");
        expect(ran).toHaveLength(1);
      } finally {
        vi.useRealTimers();
      }
    });

    it("but not more", async () => {
      vi.useFakeTimers();
      try {
        const { a, ran } = withAI(() => new Promise((r) => setTimeout(() => r(part('n("0")')), 12_500)));
        const reply = a.ask("write a funky bass line");
        await vi.advanceTimersByTimeAsync(13_000);
        expect(await reply).toMatch(/took too long to write/);
        expect(ran).toEqual([]);
      } finally {
        vi.useRealTimers();
      }
    });

    it("goes back once when it can't be played, with the reason", async () => {
      const told: ChatMessage[][] = [];
      const replies = [part("nonsense("), part('n("0")')];
      const { a, ran } = withAI(async ({ messages }) => (told.push([...messages]), replies.shift()!), (name, args) => (name === "play_part" && args.code === "nonsense(" ? "that isn't Strudel" : null));
      expect(await a.ask("write a funky bass line")).toBe("did play_part");
      expect(ran).toHaveLength(1);
      expect(told).toHaveLength(2);
      expect(told[1].at(-1)).toMatchObject({ role: "tool", tool_call_id: "1", content: expect.stringContaining("that isn't Strudel") });
    });

    it("and only once", async () => {
      let asked = 0;
      const { a, ran } = withAI(async () => (asked++, part("nonsense(")), () => "that isn't Strudel");
      expect(await a.ask("write a funky bass line")).toBe("I can't do that: that isn't Strudel.");
      expect([asked, ran]).toEqual([2, []]);
    });

    it("stops at once, and a late one is dropped", async () => {
      let answerAI: (m: ChatMessage) => void = () => {};
      const { a, ran } = withAI(() => new Promise((r) => (answerAI = r)));
      const slow = a.ask("write a funky bass line");
      a.cancel();
      answerAI(part('n("0")'));
      expect(await slow).toBe("Cancelled.");
      expect(ran).toEqual([]);
    });
  });

  it("an ordinary request is refused without a second try", async () => {
    let asked = 0;
    const { a } = withAI(async () => (asked++, calling(toolCall("launch_scene", '{"scene":12}'))));
    await a.ask("something unusual");
    expect(asked).toBe(1);
  });

  it("drops the AI's answer when something newer was asked meanwhile", async () => {
    let answerAI: (m: ChatMessage) => void = () => {};
    const { a, ran } = withAI(() => new Promise((r) => (answerAI = r)));
    const slow = a.ask("something unusual");
    await a.ask("keep this");
    answerAI(calling(toolCall("drone", '{"on":true}')));
    await slow;
    expect(ran.map((r) => r.split(":")[0])).toEqual(["keep_part"]);
  });

  it("a stop cancels the request at once", async () => {
    const { a, ran } = withAI(({ signal }) => new Promise((_, reject) => signal.addEventListener("abort", () => reject(signal.reason))));
    const slow = a.ask("something unusual");
    await Promise.resolve();
    a.cancel();
    expect(await slow).toBe("Cancelled.");
    expect(ran).toEqual([]);
  });

  it("a quick second request waits half a second at most", async () => {
    const waits: number[] = [];
    const a = new Assistant({
      complete: async () => ({ role: "assistant", content: "Which one?" }),
      conversation: fakeTalk().conversation, hasKey: () => true, model: () => "m", execute: () => "", state: () => ({}), onEvent: () => {},
      now: () => 1000,
      wait: async (ms) => void waits.push(ms),
    });
    await a.ask("something unusual");
    await a.ask("something unusual again");
    expect(waits).toEqual([500]);
  });

  it("a stop also cancels a request that is still waiting its turn", async () => {
    let turn = () => {};
    let asked = 0;
    const a = new Assistant({
      complete: async () => (asked++, { role: "assistant", content: "Which one?" }),
      conversation: fakeTalk().conversation, hasKey: () => true, model: () => "m", execute: () => "", state: () => ({}), onEvent: () => {},
      wait: () => new Promise((r) => (turn = r)),
    });
    await a.ask("something unusual");
    const second = a.ask("something unusual again");
    a.cancel();
    turn();
    expect(await second).toBe("Cancelled.");
    expect(asked).toBe(1);
  });

  it("does nothing at all when one of the calls is wrong", async () => {
    const { a, ran } = withAI(async () => calling(toolCall("drone", '{"on":true}'), toolCall("launch_scene", '{"scene":12}')));
    expect(await a.ask("something unusual")).toBe("I can't do that: scene goes from 1 to 8.");
    expect(ran).toEqual([]);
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

  it.each([
    ["broken JSON", "drop_out", '{"bars": '],
    ["something other than an object", "drop_out", "[4]"],
    ["no arguments, which would silence the band", "drop_out", "{}"],
    ["nothing at all", "fade_out", ""],
    ["no layer", "stop_part", "{}"],
    ["no value", "change_setting", '{"setting":"metronome"}'],
    ["none of its choices", "set_tempo", "{}"],
  ])("refuses a call with %s", async (_, name, args) => {
    const { a, ran } = withAI(async () => calling(toolCall(name, args)));
    expect(await a.ask("something unusual")).toMatch(/^I can't do that: /);
    expect(ran).toEqual([]);
  });

  it("runs a call that needs no arguments", async () => {
    const { a, ran } = withAI(async () => calling(toolCall("come_back", "")));
    await a.ask("something unusual");
    expect(ran).toEqual(["come_back:{} by ai"]);
  });
});
