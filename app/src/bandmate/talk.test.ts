// Conversations with the real app (without camera, sound and network): what it answers, and that
// it changes what it says and nothing else.
import { describe, expect, it } from "vitest";
import { ACTIONS, type Action } from "../core/controls/actions";
import { talkToApp } from "./talkToApp";

type Talk = ReturnType<typeof talkToApp>;

/** Everything a sentence could change. */
const all = ({ app, state }: Talk) => {
  const { mode, settingsOpen, showIntents, activeId } = state();
  return JSON.stringify([app.settings, app.nowPlaying(), app.macroVals, app.arranger.pending, app.signs.map((s) => [s.name, s.intent]), mode, settingsOpen, showIntents, activeId, app.keptParts()]);
};

/** The reply, after checking that nothing changed. */
async function onlySays(t: Talk, text: string): Promise<string> {
  const before = all(t);
  const reply = await t.say(text);
  expect(all(t)).toBe(before);
  return reply;
}

describe("every action, told and asked, in Train and in Play", () => {
  const written = (a: Action) => a.id === "play_part";
  const rows = ACTIONS.filter((a) => !written(a)).flatMap((a) => a.examples.map((e) => [e, a] as const));

  it.each(rows)("%s", async (text, a) => {
    const told = await talkToApp().say(text);
    expect(told).not.toBe("AI");
    expect(told).not.toBe("");
    const canAsk = !/^(?:what|signs|my signs|just|sign one|the )/.test(text);
    if (canAsk) expect(await talkToApp().say(`can you ${text}?`)).toBe(told);
    const inPlay = [await talkToApp({ mode: "play" }).say(text), canAsk && (await talkToApp({ mode: "play" }).say(`could you ${text}`))].filter((r) => r !== false);
    for (const reply of inPlay) {
      if (a.voice === "train") expect(reply).toMatch(/^I can't do that while you play\. Go to Train first/);
      else expect(reply).toBe(told);
    }
  });

  it.each(ACTIONS.filter((a) => a.asks).map((a) => [a.id, a] as const))("“can you change…” for %s only gets an answer", async (_, a) => {
    const words = ["chord", "chords", "drone", "congas", "drums", "bass line", "kept parts", "scenes", "sections", "volume", "sign sets", "sign one", "signs", "modifiers", "mode", "logs"].filter((w) => a.asks!.test(`change ${w}`) || a.asks!.test(`clear ${w}`) || a.asks!.test(`rename ${w}`));
    expect(words).not.toEqual([]);
    for (const w of words) {
      const verb = a.asks!.test(`change ${w}`) ? "change" : a.asks!.test(`clear ${w}`) ? "clear" : "rename";
      expect(await onlySays(talkToApp(), `can you ${verb} the ${w}?`)).toMatch(/^Yes\. Say “/);
    }
  });
});

describe("half a sentence does nothing", () =>
  it.each([
    "bring in the", "turn off the", "turn the", "stop the", "kill the", "set the tempo to", "switch to the", "go to the", "go to", "drop out for", "fade out over", "add a", "add", "change the key to", "key of",
    "set brightness to", "sign one should", "put that on", "clear the", "open the", "raise the", "make it", "can you turn", "put the congas", "bring in the congas and the", "tempo 100 and", "drop out for four bars and then",
    "start the drone and go to the", "metronome on and set the", "don't", "can you please", "the", "tempo", "metronome",
  ])("%s", async (text) => {
    const t = talkToApp();
    await t.say("bring in the shaker");
    expect(await onlySays(t, text)).not.toBe("");
  }));

describe("one bad part, and nothing happens", () =>
  it.each([
    ["bring in the congas and scene three", "I can't do that: scenes are in Logic, and it isn't connected."],
    ["tempo 100 and set the time signature to purple", "I can't do that. Time signature: 4/4, 3/4, 6/8, 5/8, 7/8, 5/4 or 12/8."],
    ["metronome on and delete sign one", "I can't do that: deleting is only done by hand, in Train."],
    ["turn on the drone and use the jazz signs", "I can't do that: no sign set called jazz; you have Main."],
    ["tempo 100 and turn the metronome down", "I can't do that. Metronome: on or off."],
    ["bring in the congas and start the camera", "I can't do that: press “Start camera + sound” at the top."],
  ])("%s", async (text, reply) => expect(await onlySays(talkToApp({ daw: false }), text)).toBe(reply)));

describe("not what was asked", () =>
  it.each([
    ["don't stop", "OK, nothing changed."],
    ["don't stop the congas", "OK, nothing changed."],
    ["please don't pause", "OK, nothing changed."],
    ["do not turn on the metronome", "OK, nothing changed."],
    ["don't bring in the congas yet", "OK, nothing changed."],
    ["don't change the key to G", "OK, nothing changed."],
    ["don't go to play", "OK, nothing changed."],
    ["I didn't say stop", "OK, nothing changed."],
    ["not the congas", "OK, nothing changed."],
    ["you can't stop the shaker", "OK, nothing changed."],
    ["don't clear the MIDI log", "OK, nothing changed."],
  ])("%s", async (text, reply) => {
    const t = talkToApp();
    await t.say("bring in the shaker");
    expect(await onlySays(t, text)).toBe(reply);
  }));

describe("questions never act", () =>
  it.each<[string, string | RegExp]>([
    ["is the drone on?", "shaker"],
    ["are the congas playing?", "shaker"],
    ["is the shaker on?", "shaker"],
    ["what are you playing?", "shaker"],
    ["what key are we in?", /^Key D major/],
    ["what's the key?", /^Key D major/],
    ["how fast are we going?", /^Tempo is 90/],
    ["what tempo is this?", /^Tempo is 90/],
    ["what time signature are we in?", /^Time signature 4\/4/],
    ["is the metronome off?", /^Yes\. Metronome is off/],
    ["how do I turn on the metronome?", /Say “metronome on”/],
    ["how do I change the tempo?", /Say “tempo/],
    ["how do I bring in the congas?", /Say “bring in the congas”/],
    ["what happens if I say stop?", /./],
    ["did you stop the shaker?", "shaker"],
    ["should I bring in the congas?", /./],
    ["when do the congas come in?", /./],
    ["who turned on the metronome?", /./],
    ["why is it so loud?", /./],
    ["does the metronome work?", /./],
    ["where is the metronome?", /./],
    ["was that the five chord?", /./],
    ["have you stopped the shaker?", /./],
    ["what does drop out do?", /./],
  ])("%s", async (text, reply) => {
    const t = talkToApp();
    await t.say("bring in the shaker");
    const said = await onlySays(t, text);
    if (typeof reply === "string") expect(said).toBe(reply);
    else expect(said).toMatch(reply);
  }));

const BY_HAND_DELETE = "I can't do that: deleting is only done by hand, in Train.";
const RECORD = "I can't do that: a sign is recorded by hand, with its Record button in Train.";
const FILES = "I can't do that: files are saved and loaded by hand, in Train.";
const CAMERA = "I can't do that: press “Start camera + sound” at the top.";
const AI_KEY = "I can't do that: type the AI key in Settings yourself.";
describe("refused, with where to do it", () => {
  it.each([
    ["delete the sign called sign one", BY_HAND_DELETE],
    ["can you delete all of my signs?", BY_HAND_DELETE],
    ["get rid of sign two", BY_HAND_DELETE],
    ["erase everything", BY_HAND_DELETE],
    ["delete the jazz sign set", BY_HAND_DELETE],
    ["record a sign called chorus", RECORD],
    ["I want to teach you a new sign", RECORD],
    ["let's record a new sign", RECORD],
    ["load my signs from a file", FILES],
    ["save this to a file", FILES],
    ["export my signs", FILES],
    ["turn on the camera", CAMERA],
    ["switch off the camera", CAMERA],
    ["here's my api key", AI_KEY],
    ["change my openrouter key", AI_KEY],
    ["let me tap the tempo", "I can't do that: set a tempo instead, for example “tempo 120”."],
    ["set the volume to purple", "AI"],
    ["put the congas on the stop sign", "I can't do that: “Stop” always pauses and carries on, so that you can rely on it. Use another sign."],
  ])("%s", async (text, reply) => expect(await onlySays(talkToApp(), text)).toBe(reply));

  it.each(["rename sign one to verse", "sign one should play the congas", "put the shaker on sign two", "switch to the jazz signs", "use sonnet for the AI model", "sound comes from Logic", "turn on speech on this computer"])(
    "in Play: %s", async (text) => expect(await onlySays(talkToApp({ mode: "play" }), text)).toMatch(/^I can't do that while you play\. Go to Train first/));

  it("“next beat” gets the two that exist", async () => {
    for (const text of ["go to the four chord on the next beat", "bring in the congas on the next beat"]) expect(await onlySays(talkToApp(), text)).toBe("I can't do that: changes land right away or on the next bar, not on a beat.");
    expect(await onlySays(talkToApp(), "changes on the next beat")).toMatch(/right away or on the next bar/);
  });

  it("only the music can wait for the bar", async () => {
    expect(await onlySays(talkToApp(), "metronome on on the next bar")).toBe("I can't do that: only the music can wait for the next bar.");
  });
});

describe("follow-ups", () => {
  const talk = async (...lines: [string, string | RegExp][]) => {
    const t = talkToApp();
    for (const [text, reply] of lines) expect([text, await t.say(text)]).toEqual([text, typeof reply === "string" ? reply : expect.stringMatching(reply)]);
    return t;
  };

  it("after a setting changed by voice", () => talk(["tempo 100", "Tempo 90 → 100"], ["a bit more", "Tempo 100 → 106"], ["again", "Tempo 106 → 112"], ["and again", "Tempo 112 → 118"], ["down ten", "Tempo 118 → 108"], ["what was that", "Tempo 118 → 108"], ["undo", "Tempo back to 118"], ["undo that", "Tempo back to 112"]));
  it("off and on", () => talk(["metronome on", "Metronome on"], ["turn it off", "Metronome off"], ["turn it back on", "Metronome on"], ["is it on?", /^Yes\. Metronome is on/]));
  it("after a knob", () => talk(["louder", "Intensity 70%"], ["again", "Intensity 90%"], ["a bit more", "Intensity 100%"]));
  it("after something changed by hand", async () => {
    const t = talkToApp();
    t.app.controls.set("tempo", 120);
    expect(await t.say("a bit more")).toBe("Tempo 120 → 126");
    t.app.controls.set("metronome", true);
    expect(await t.say("turn it off")).toBe("Metronome off");
    t.app.controls.set("tempo", 60);
    expect(await t.say("put it back")).toBe("Tempo 60 → 126");
  });
  it("undo keeps what was changed by hand since", async () => {
    const t = await talk(["tempo 100", "Tempo 90 → 100"]);
    t.app.controls.set("metronome", true);
    await t.say("undo");
    expect(t.app.settings).toMatchObject({ bpm: 90, metro: true });
    await t.say("tempo 100");
    t.app.controls.set("tempo", 130);
    await t.say("undo");
    expect(t.app.settings.bpm).toBe(130);
  });
  it("undo of each kind", async () => {
    const t = await talk(["go to play", "now in Play"], ["undo", "the screen is back the way it was"], ["sign one is called verse", /Verse/], ["undo", /Sign 1/], ["clear the Kazoo log", "Kazoo log cleared"], ["undo", "I can't undo that: a cleared log is gone"]);
    expect(t.state().mode).toBe("train");
  });
  it("pause, carry on, and stop, which can't be carried on from", async () => {
    const t = await talk(["turn on the drone", "drone on"], ["pause", /^paused/], ["carry on", "carrying on"], ["stop", "stopped everything"], ["carry on", "nothing is paused"]);
    expect(t.app.nowPlaying()).toBe("nothing is playing");
  });
});

describe("“on the next bar” and “right away” count for that request only", () => {
  it.each([
    ["none", "go to the four chord on the next bar", "bar"],
    ["bar", "go to the four chord right away", "none"],
    ["bar", "go to the four chord", "bar"],
    ["none", "on the next bar go to the four chord", "bar"],
  ] as const)("changes land “%s”: %s", async (quant, text, used) => {
    const t = talkToApp({ settings: { quant } });
    const seen: string[] = [];
    const { runIntent } = t.app;
    t.app.runIntent = (...args) => {
      seen.push(t.app.engine.quantize);
      runIntent.apply(t.app, args);
    };
    expect(await t.say(text)).toBe("chord IV (G)");
    expect(seen).toEqual([used]);
    expect([t.app.engine.quantize, t.app.settings.quant]).toEqual([quant, quant]);
  });
});
