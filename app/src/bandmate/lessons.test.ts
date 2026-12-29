// Learning a wording from the AI, with the real app: only the network is a stand-in.
import { describe, expect, it, vi } from "vitest";
import { talkToApp } from "./talkToApp";

type Calls = [name: string, args: object][];

/** The app, with an AI that always answers with these calls (or these words). */
function withAI(answer: Calls | string) {
  const t = talkToApp();
  t.app.assistant.minGapMs = 0;
  const asked: string[] = [];
  const ai = { answer };
  vi.stubGlobal("fetch", async (url: unknown, init?: RequestInit) => {
    if (!String(url).includes("openrouter")) return new Promise(() => {});
    asked.push((JSON.parse(String(init!.body)) as { messages: { content: string }[] }).messages.at(-1)!.content);
    const { answer: a } = ai;
    const message = typeof a === "string" ? { content: a } : { content: null, tool_calls: a.map(([name, args], i) => ({ id: String(i), type: "function", function: { name, arguments: JSON.stringify(args) } })) };
    return new Response(JSON.stringify({ choices: [{ message: { role: "assistant", ...message } }] }));
  });
  const tell = async (text: string) => {
    t.app.ask(text, "voice");
    await vi.advanceTimersByTimeAsync(20);
    return t.state().caption?.text ?? "";
  };
  return { ...t, ai, asked, tell, lessons: () => t.state().lessons };
}
const LOUDER: Calls = [["set_knob", { knob: "Intensity", change: 25 }]];

describe("a wording the AI understood", () => {
  it("is offered, and once accepted works without the AI", async () => {
    const t = withAI(LOUDER);
    await t.tell("thicken it up");
    expect(t.lessons().offers).toMatchObject([{ text: "thicken it up", calls: [{ name: "set_knob" }] }]);
    await t.tell("thicken it up");
    expect(t.asked).toHaveLength(2); // nothing changes by itself
    t.app.rememberPhrase(t.lessons().offers[0].key);
    const before = t.app.macroVals[0];
    await t.tell("please thicken it up");
    expect(t.asked).toHaveLength(2);
    expect(t.app.macroVals[0]).toBeGreaterThan(before);
    t.app.forgetPhrase(t.lessons().phrases[0].key);
    await t.tell("thicken it up");
    expect(t.asked).toHaveLength(3);
  });

  it("isn't offered when it was undone", async () => {
    const t = withAI(LOUDER);
    await t.tell("thicken it up");
    await t.tell("undo");
    expect(t.lessons().offers).toEqual([]);
  });

  it("isn't offered when it couldn't be done, or the AI only answered", async () => {
    const t = withAI([["launch_scene", { scene: 12 }]]);
    await t.tell("take me somewhere new");
    t.ai.answer = "I can't do that, but I can play a drone.";
    await t.tell("play the kazoo solo");
    expect(t.asked).toHaveLength(2);
    expect(t.lessons().offers).toEqual([]);
  });

  it("isn't offered when it only answers a question from the AI", async () => {
    const t = withAI("Which instrument do you want?");
    await t.tell("surprise us with something");
    t.ai.answer = LOUDER;
    await t.tell("whatever feels good");
    expect(t.asked).toHaveLength(2);
    expect(t.lessons().offers).toEqual([]);
  });

  it("never replaces what Kazoo already understands", async () => {
    const t = withAI(LOUDER);
    await t.tell("thicken it up");
    const { key } = t.lessons().offers[0];
    t.app.rememberPhrase(key);
    const [phrase] = t.lessons().phrases;
    (phrase as { key: string }).key = "stop";
    expect(await t.tell("stop")).not.toMatch(/Intensity/);
  });
});
