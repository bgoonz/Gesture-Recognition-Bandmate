// Everything Kazoo can do besides changing a control: said in the ways the list gives, asked
// about, and refused.
import { describe, expect, it } from "vitest";
import { ACTIONS, BY_HAND, type Action } from "../controls/actions";
import type { ControlContext } from "../controls/types";
import type { Sign } from "../signs/types";
import { fakeTalk } from "./fakeTalk";
import type { ToolCall } from "./tools";

type State = Partial<Omit<ControlContext, "settings">>;

const SIGNS = ["Sign 1", "Sign 2"].map((name, i) => ({ id: `s${i}`, name, intent: { type: "NONE" }, variants: [] })) as unknown as Sign[];
const talk = (state: State = {}) => fakeTalk({}, state, SIGNS);

/** What a sentence does, or the answer. */
function meaning(text: string, state: State = {}): ToolCall[] | string {
  const m = talk(state).conversation.understand(text, "voice");
  return m.kind === "calls" ? m.calls : m.kind === "answer" ? m.text : "AI";
}

/** Written by the AI, so they need it even when said exactly like this. */
const WRITTEN = ["play_part"];
function does(a: Action, m: ToolCall[] | string): boolean {
  if (typeof m === "string") return a.id === "help" && m.startsWith("Music: ");
  return m.some((c) => c.name === a.id || (c.name === "control" && !!a.commands));
}

const said = ACTIONS.filter((a) => !WRITTEN.includes(a.id)).flatMap((a) => a.examples.map((e) => [e, a] as const));

describe("every example in the list works, as an order and as a question", () => {
  it.each(said)("%s", (text, a) => {
    const m = meaning(text);
    expect({ text, m, works: does(a, m) }).toEqual({ text, m, works: true });
    if (/^(?:what|signs|my signs|just|sign one|the )/.test(text)) return; // can't follow "can you"
    expect(meaning(`can you ${text}?`)).toEqual(m);
    expect(meaning(`please ${text}`)).toEqual(m);
  });
});

describe("the app", () => {
  it.each<[string, string, object]>([
    ["go to train", "set_mode", { mode: "train" }],
    ["train mode", "set_mode", { mode: "train" }],
    ["switch to play mode", "set_mode", { mode: "play" }],
    ["can you go back to the train screen", "set_mode", { mode: "train" }],
    ["open the settings", "settings_panel", { open: true }],
    ["how about closing the settings", "settings_panel", { open: false }],
    ["hide the actions", "show_actions", { on: false }],
    ["clear the MIDI log", "clear_log", { log: "midi" }],
    ["clear the Kazoo log", "clear_log", { log: "kazoo" }],
    ["my signs fire while I'm drumming", "fix_signs", { problem: "fires while drumming" }],
    ["signs fire while I drum", "fix_signs", { problem: "fires while drumming" }],
    ["my signs get missed", "fix_signs", { problem: "gets missed" }],
    ["undo the sign fix", "undo_sign_fix", {}],
    ["play the kept part sparse funk bass", "play_kept_part", { name: "sparse funk bass" }],
  ])("%s", (text, name, args) => expect(meaning(text)).toEqual([{ name, args }]));

  it("asks which log", () => expect(meaning("clear the log")).toMatch(/^Say “clear the MIDI log” or “clear the Kazoo log”/));
});

describe("pause is not panic", () => {
  it.each(["pause", "pause the music", "can you pause?", "pause everything"])("%s", (t) => expect(meaning(t)).toEqual([{ name: "pause", args: { on: true } }]));
  it.each(["carry on", "resume", "keep going", "continue playing"])("%s", (t) => expect(meaning(t)).toEqual([{ name: "pause", args: { on: false } }]));
  it.each(["stop", "stop the music", "stop everything", "stop playing", "can you stop?", "panic"])("%s", (t) => expect(meaning(t)).toEqual([{ name: "stop_all", args: {} }]));
  it("a stop works in every state", () => expect(meaning("stop", { started: false, mode: "play", hasAiKey: false, dawConnected: false })).toEqual([{ name: "stop_all", args: {} }]));
});

describe("a request in other words", () => {
  it.each<[string, string, object]>([
    ["can you turn on the drone?", "drone", { on: true }],
    ["turn off the drone", "drone", { on: false }],
    ["turn on the congas", "rhythm", { pattern: "congas", on: true }],
    ["could you turn off the congas", "rhythm", { pattern: "congas", on: false }],
    ["how about bringing in the congas", "rhythm", { pattern: "congas", on: true }],
  ])("%s", (text, name, args) => expect(meaning(text)).toEqual([{ name, args }]));

  it("how about turning on the metronome", () => expect(talk().say("how about turning on the metronome")).toBe("Metronome on"));
});

describe("“can you…” without saying what to do only gets an answer", () => {
  it.each([
    ["can you change the drums?", /^Yes\. Say “add a cowbell” or “take out the hi-hats”/],
    ["change the drums", /^Say “add a cowbell” or “take out the hi-hats”/],
    ["can you control the drone?", /^Yes\. Say “drone on” or “drone off”/],
    ["can you change the mode?", /^Yes\. Say “go to Play” or “go to Train”/],
  ])("%s", (text, answer) => expect(meaning(text)).toMatch(answer));

  it("says why not", () => {
    expect(meaning("can you change scenes?", { dawConnected: false })).toBe("Not right now: scenes are in Logic, and it isn't connected.");
    expect(meaning("can you change the drums?", { started: false })).toBe("Not right now: press “Start camera + sound” first.");
    expect(meaning("can you change my signs?", { mode: "play" })).toMatch(/^I can't do that.*Train/);
  });
});

describe("what isn't possible now is refused, with the reason", () => {
  it("scenes without Logic", () => {
    expect(meaning("scene three", { dawConnected: false })).toBe("I can't do that: scenes are in Logic, and it isn't connected.");
    expect(meaning("scene three")).toEqual([{ name: "launch_scene", args: { scene: 3 } }]);
  });

  it("a written part without an AI key", () => {
    expect(meaning("write a sparse riff", { hasAiKey: false })).toMatch(/^I can't do that: .*OpenRouter key in Settings\.$/);
    expect(meaning("write a sparse riff")).toBe("AI");
  });

  it("music before the start button", () => expect(meaning("bring in the congas", { started: false })).toBe("I can't do that: press “Start camera + sound” first."));

  it("what only the app knows", () => {
    const t = talk({ check: (name) => (name === "use_vocabulary" ? "no sign set called jazz; you have Main" : null) });
    expect(t.say("use the jazz signs")).toBe("I can't do that: no sign set called jazz; you have Main.");
  });
});

describe("Train only", () => {
  const train = ACTIONS.filter((a) => a.voice === "train");
  it("is everything about signs, and nothing else", () => expect(ACTIONS.filter((a) => (a.area === "signs") !== (a.voice === "train"))).toEqual([]));

  it.each(train.flatMap((a) => a.examples.map((e) => [e, a] as const)))("%s", (text, a) => {
    expect(meaning(text, { mode: "train" })).toMatchObject([{ name: a.id }]);
    const refused = meaning(text, { mode: "play" });
    expect(refused).toMatch(/^I can't do that/);
    expect(refused).toMatch(/Train/);
  });

  it("change what a modifier does", () => expect(meaning("the modifier on sign one should be minor")).toMatchObject([{ name: "change_modifier", args: { change: "minor" } }]));
});

describe("only by hand", () => {
  const SAID: Record<string, string[]> = {
    delete: ["delete sign one", "remove the kept part", "clear all", "delete all my signs", "delete this sign set"],
    record: ["record a new sign", "teach a sign", "record a modifier", "train the sign"],
    files: ["save my signs to a file", "load a file"],
    start: ["start the camera", "turn off the camera"],
    ai_key: ["change the ai key", "set the api key"],
    tap_tempo: ["tap tempo", "tap the tempo"],
  };
  it("each has a sentence here", () => expect(Object.keys(SAID).sort()).toEqual(BY_HAND.map((x) => x.id).sort()));

  it.each(BY_HAND.flatMap((x) => (SAID[x.id] ?? []).map((s) => [s, x.where] as const)))("%s", (text, where) => {
    expect(meaning(text)).toBe(`I can't do that: ${where}.`);
    expect(meaning(`can you ${text}?`)).toBe(`I can't do that: ${where}.`);
  });
});

describe("what can you do", () => {
  it("answers by area", () => {
    const reply = meaning("what can you do?");
    for (const area of ["Music: ", "Settings: ", "Signs: ", "The app: "]) expect(reply).toContain(area);
  });

  it("and for one area or thing", () => {
    expect(meaning("what can you do with signs?")).toContain("sign one is called verse");
    expect(meaning("what can you do with the drums?")).toMatch(/^Say “add a cowbell” or “take out the hi-hats”/);
    expect(meaning("what can you do with settings?")).toContain("Metronome");
  });
});
