// Modifiers by voice, with the real app: added, changed and removed, what a sign's meaning allows,
// questions that change nothing, and undo.
import { describe, expect, it } from "vitest";
import { INTENT_CHOICES, type Intent } from "../core/intents/intents";
import { sayToAdd } from "../core/signs/modifierNames";
import { changesFor, describeChange } from "../core/signs/modifiers";
import { STOP_ID } from "../core/signs/types";
import { talkToApp } from "./talkToApp";

const CHORD_IV: Intent = { type: "SET_CHORD", degree: 3 };
const CONGAS: Intent = { type: "RHYTHM_TOGGLE", pattern: "congas" };
const TAKE = { hand: "Right", frames: Array.from({ length: 12 }, (_, i) => ({ t: i * 33, x: 0.5, y: 0.5, roll: i * 0.1, palm: 0.2, tips: [1, 2, 2, 2, 2] })) };

/** Sign 1 plays the four chord, Sign 2 the five chord; `more` signs follow. */
function talk(options?: Parameters<typeof talkToApp>[0]) {
  const t = talkToApp(options);
  const { app } = t;
  const sign = (name: string) => app.signs.find((s) => s.name === name)!;
  app.updateSign(sign("Sign 1").id, { intent: CHORD_IV });
  app.updateSign(sign("Sign 2").id, { intent: { type: "SET_CHORD", degree: 4 } });
  const modifiers = (name: string) => (sign(name).modifiers ?? []).map((m) => describeChange(m.change));
  /** Records something for its first modifier. */
  const record = (name: string) => app.updateModifier(sign(name).id, sign(name).modifiers![0].id, { takes: [TAKE] });
  const signs = () => JSON.stringify(app.signs);
  /** The reply, after checking that no sign changed. */
  const onlySays = async (text: string) => {
    const before = signs();
    const reply = await t.say(text);
    expect(signs()).toBe(before);
    return reply;
  };
  return { ...t, sign, modifiers, record, onlySays };
}

describe("add a modifier", () => {
  it.each([
    ["add a modifier to sign two that makes it minor", "Sign 2", "minor"],
    ["can you add a minor modifier to sign two?", "Sign 2", "minor"],
    ["give the four chord a seventh modifier", "Sign 1", "seventh"],
    ["give sign two a modifier that makes it diminished", "Sign 2", "diminished"],
    ["add a modifier that makes sign two augmented", "Sign 2", "augmented"],
    ["add a modifier that makes it major to sign two", "Sign 2", "major"],
    ["sign two needs a minor modifier", "Sign 2", "minor"],
    ["I'd like to add a swap major and minor modifier to sign one", "Sign 1", "swap major / minor"],
    ["add a modifier to Stop that comes back in after four bars", "Stop", "back in after 4 bars"],
    ["add a modifier to stop that brings everything back in two bars", "Stop", "back in after 2 bars"],
    ["add a modifier to the stop sign that only stops the chord", "Stop", "stop only the chord"],
    ["add a modify her to sign two that makes it miner", "Sign 2", "minor"],
    ["add a minor modified to sign to", "Sign 2", "minor"],
    ["give the for chord a seventh modifier", "Sign 1", "seventh"],
    ["make a modifier for sign two that makes it minor", "Sign 2", "minor"],
    ["go ahead and make a new minor modifier for sign two", "Sign 2", "minor"],
  ])("%s", async (text, name, change) => {
    const t = talk();
    expect(await t.say(text)).toBe(`${name} has a new modifier: ${change}. Record ${name} first, then the modifier, in Train`);
    expect(t.modifiers(name)).toEqual([change]);
    expect(t.state()).toMatchObject({ selectedSignId: t.sign(name).id, shownModifier: { id: t.sign(name).modifiers![0].id }, recording: null });
    await t.say("undo");
    expect(t.modifiers(name)).toEqual([]);
  });

  it("says where to record it when the sign itself is recorded", async () => {
    const t = talk();
    t.sign("Sign 2").variants[0].samples.push([0]);
    expect(await t.say("add a minor modifier to sign two")).toBe("Sign 2 has a new modifier: minor. Press Record next to it, on Sign 2 in Train");
  });

  const kinds = [CHORD_IV, { type: "PLAY_CHORD", root: 0, quality: "major" }, CONGAS, { type: "CHORD_OFF" }, { type: "DRONE_TOGGLE" }, { type: "SET_SCENE", scene: 1 }, INTENT_CHOICES.find((c) => c.intent.type === "PROGRESSION_TOGGLE")!.intent] as Intent[];
  it.each(kinds.map((k) => [k.type, k] as const))("offers exactly what the menu in Train offers: %s", async (_, intent) => {
    const t = talk();
    t.app.updateSign(t.sign("Sign 2").id, { intent });
    for (const change of changesFor(intent)) {
      const text = sayToAdd(t.sign("Sign 2"), change);
      const reply = await t.say(text);
      expect([text, reply, t.modifiers("Sign 2")]).toEqual([text, expect.stringContaining("has a new modifier"), [describeChange(change)]]);
      await t.say("undo");
    }
  });
});

describe("what a modifier may do depends on what the sign does", () => {
  const STOP = "I can't do that: a modifier on Stop can be back in after 1, 2, 4 or 8 bars, stop only the chord, stop only the rhythms or stop everything for good (panic).";
  const CHORD = "I can't do that: a modifier on Sign 2 can be swap major / minor, minor, major, augmented, diminished or seventh.";
  it.each([
    ["make Stop minor", STOP],
    ["add a minor modifier to stop", STOP],
    ["add a modifier to stop that comes back in after three bars", STOP],
    ["add a modifier to sign two that comes back in after four bars", CHORD],
    ["add a purple modifier to sign two", CHORD],
    ["add a congas modifier to sign two", CHORD],
    ["add a minor modifier to sign nine", "I can't do that: no sign called sign nine; you have Stop, Sign 1, Sign 2."],
    ["change the modifier on sign two to minor", "I can't do that: Sign 2 has no modifier yet."],
    ["remove the modifier from sign two", "I can't do that: Sign 2 has no modifier yet."],
  ])("%s", async (text, reply) => expect(await talk().onlySays(text)).toBe(reply));

  it("nothing on a sign that plays nothing", async () => {
    const t = talk();
    t.app.updateSign(t.sign("Sign 2").id, { intent: { type: "NONE" } });
    expect(await t.onlySays("add a minor modifier to sign two")).toBe("I can't do that: Sign 2 plays nothing yet. Choose what it plays first.");
  });

  it("not the same one twice, nor one that another sign shares", async () => {
    const t = talk();
    await t.say("add a minor modifier to sign two");
    expect(await t.onlySays("add a minor modifier to sign two")).toBe("I can't do that: Sign 2 already has that modifier. Record it in Train.");
    expect(await t.onlySays("add a minor modifier to sign one")).toBe("I can't do that: that modifier already works on Sign 1: it was taught on Sign 2.");
    expect(await t.onlySays("remove the minor modifier from sign one")).toBe("I can't do that: that modifier was taught on Sign 2, so ask for it there.");
  });
});

describe("change and remove", () => {
  it.each([
    "make sign two's modifier a seventh instead", "change the modifier on sign two to seventh", "the modifier on sign two should be seventh", "change sign two's modifier from minor to seventh",
    "change the minor modifier on sign two to a seventh", "could you make the five chord's modifier a seventh", "make sign two's modify her a seventh",
  ])("%s", async (text) => {
    const t = talk();
    await t.say("add a minor modifier to sign two");
    t.record("Sign 2");
    expect(await t.say(text)).toBe("Sign 2 with its modifier: seventh (was minor)");
    expect(t.sign("Sign 2").modifiers![0].takes).toEqual([TAKE]);
    await t.say("undo");
    expect(t.modifiers("Sign 2")).toEqual(["minor"]);
  });

  const REMOVE = ["remove the minor modifier from sign two", "delete sign two's modifier", "can you take the modifier off sign two?", "get rid of the minor modifier on sign two", "delete the miner modifier from sign to"];

  it.each(REMOVE)("%s, before it is recorded", async (text) => {
    const t = talk();
    await t.say("add a minor modifier to sign two");
    expect(await t.say(text)).toBe("Sign 2 no longer has the modifier minor, and neither do your other chord signs. Say “undo” to get it back");
    expect(t.modifiers("Sign 2")).toEqual([]);
    expect(await t.say("undo")).toBe("Sign 2 has its modifier minor again");
    expect(t.modifiers("Sign 2")).toEqual(["minor"]);
  });

  it.each([...REMOVE, "turn on the metronome and remove the modifier from sign two"])("%s: not once it is recorded, but its button is in view", async (text) => {
    const t = talk();
    await t.say("add a minor modifier to sign two");
    t.record("Sign 2");
    t.app.selectSign(null);
    expect(await t.onlySays(text)).toBe("I can't do that: “minor” on Sign 2 has a recording. Remove it by hand, in Train.");
    expect(t.app.settings.metro).toBe(false);
    expect(t.state()).toMatchObject({ selectedSignId: t.sign("Sign 2").id, shownModifier: { id: t.sign("Sign 2").modifiers![0].id } });
  });
});

describe("undo never throws away what was recorded since", () => {
  it("a modifier that Kazoo added and that was then recorded", async () => {
    const t = talk();
    await t.say("add a minor modifier to sign two");
    t.record("Sign 2");
    expect(await t.say("undo")).toBe("Sign 2 keeps the modifier minor, because you recorded it");
    expect(t.sign("Sign 2").modifiers![0].takes).toEqual([TAKE]);
  });

  it("nor a modifier that was added by hand after a new name", async () => {
    const t = talk();
    await t.say("sign two is called verse");
    t.app.addModifier(t.sign("Verse").id);
    await t.say("undo");
    expect(t.modifiers("Sign 2")).toHaveLength(1);
  });
});

describe("undo in another sign set", () => {
  const changed = async (request: string, before: (t: ReturnType<typeof talk>, copy: string, main: string) => void) => {
    const t = talk();
    await t.say("add a minor modifier to sign two");
    t.record("Sign 2");
    const main = t.app.vocabulary.id;
    t.app.createVocabulary("Copy", true); // its signs have the same ids
    const copy = t.app.vocabulary.id;
    t.app.removeModifier(t.sign("Sign 2").id, t.sign("Sign 2").modifiers![0].id);
    before(t, copy, main);
    await t.say(request);
    expect(t.modifiers("Sign 2")).toEqual(["seventh"]);
    return { t, main, copy, inSet: (id: string) => t.app.vocabularies().find((v) => v.id === id)!.signs.find((s) => s.name === "Sign 2")!.modifiers!.map((m) => [describeChange(m.change), m.takes]) };
  };

  it("puts the change back in the set it was made in, with its recording", async () => {
    const { t, main, copy, inSet } = await changed("make sign two's modifier a seventh", (x, _, m) => x.app.useVocabulary(m));
    t.app.useVocabulary(copy);
    expect(await t.say("undo")).toBe("in the Main signs, Sign 2 with its modifier: minor again");
    expect([inSet(main), inSet(copy)]).toEqual([[["minor", [TAKE]]], []]);
  });

  it("also when the same request changed the set", async () => {
    const { t, main, copy, inSet } = await changed("use the main signs and make sign two's modifier a seventh", () => {});
    expect(t.app.vocabulary.id).toBe(main);
    await t.say("undo");
    expect([t.app.vocabulary.id, inSet(main), inSet(copy)]).toEqual([copy, [["minor", [TAKE]]], []]);
  });
});

describe("which one?", () => {
  it("two signs that play the same chord", async () => {
    const t = talk();
    t.app.updateSign(t.sign("Sign 2").id, { intent: CHORD_IV });
    expect(await t.onlySays("add a minor modifier to the four chord")).toBe("Sign 1, or Sign 2?");
    expect(await t.say("sign two")).toContain("Sign 2 has a new modifier: minor");
    expect(t.modifiers("Sign 1")).toEqual([]);
  });

  it("two modifiers on one sign", async () => {
    const t = talk();
    await t.say("add a minor modifier to sign two");
    await t.say("add a seventh modifier to sign two");
    expect(await t.onlySays("remove the modifier from sign two")).toBe("Minor, or seventh?");
    await t.say("the second one");
    expect(t.modifiers("Sign 2")).toEqual(["minor"]);
  });

  it("coming back after an unsaid number of bars", async () => {
    const t = talk();
    expect(await t.onlySays("add a modifier to stop that comes back in")).toBe("Back in after 1 bar, or back in after 2 bars, or back in after 4 bars, or back in after 8 bars?");
    await t.say("four bars");
    expect(t.modifiers("Stop")).toEqual(["back in after 4 bars"]);
  });

  it("and the rest of the request waits for the answer", async () => {
    const t = talk();
    t.app.updateSign(t.sign("Sign 2").id, { intent: CHORD_IV });
    expect(await t.onlySays("turn on the metronome and add a minor modifier to the four chord")).toBe("Sign 1, or Sign 2?");
    expect(t.app.settings.metro).toBe(false);
    await t.say("the first one");
    expect(t.app.settings.metro).toBe(true);
    expect(t.modifiers("Sign 1")).toEqual(["minor"]);
  });
});

describe("questions only get an answer", () => {
  it.each([
    ["what modifiers does sign two have?", "Modifiers on Sign 2: minor (not recorded yet)"],
    ["what modifiers does sign one have?", "Modifiers on Sign 1: minor (not recorded yet), from Sign 2"],
    ["what does the modifier on sign two do?", "Modifiers on Sign 2: minor (not recorded yet)"],
    ["is the minor modifier on sign two a seventh?", "Modifiers on Sign 2: minor (not recorded yet)"],
    ["does the minor modifier on sign two make it a seventh?", "Modifiers on Sign 2: minor (not recorded yet)"],
    ["should the minor modifier on sign two be a seventh?", "Modifiers on Sign 2: minor (not recorded yet)"],
    ["does Stop have any modifiers?", "Stop has no modifiers. Say “add a modifier to Stop that comes back in after 1 bar”"],
    ["what modifiers can sign two have?", "Modifiers on Sign 2 can be swap major / minor, minor, major, augmented, diminished or seventh. Say “add a major modifier to Sign 2”"],
    ["what can a modifier on stop do?", /^Modifiers on Stop can be back in after 1, 2, 4 or 8 bars, /],
    ["can you add a modifier to sign two?", "Yes. Say “add a major modifier to Sign 2”"],
    ["could you add a modifier to stop?", "Yes. Say “add a modifier to Stop that comes back in after 1 bar”"],
    ["add a modifier to sign two", /^Modifiers on Sign 2 can be /],
    ["add a modifier to sign two that makes it", /^Modifiers on Sign 2 can be /],
    ["make sign two seventh", /^Modifiers on Sign 2 can be /],
    ["change sign two's modifier", /^Modifiers on Sign 2 can be /],
    ["can you add a modifier?", "Yes. Say “add a minor modifier to sign one” or “give sign one a seventh modifier”."],
    ["don't remove the modifier from sign two", "OK, nothing changed."],
    ["record a modifier for sign two", /^I can't do that: a sign is recorded by hand/],
    ["clear the modifier on sign two", /^I can't do that: deleting is only done by hand/],
  ])("%s", async (text, reply) => {
    const t = talk();
    await t.say("add a minor modifier to sign two");
    const said = await t.onlySays(text);
    if (typeof reply === "string") expect(said).toBe(reply);
    else expect(said).toMatch(reply);
  });
});

describe("only in Train", () => {
  it.each(["add a minor modifier to sign two", "can you add a modifier to sign two?", "make sign two's modifier a seventh", "remove the modifier from sign two"])("%s", async (text) =>
    expect(await talk({ mode: "play" }).onlySays(text)).toMatch(/^I can't do that while you play\. Go to Train first/));
  it("but asking is fine", async () => expect(await talk({ mode: "play" }).onlySays("what modifiers does sign two have?")).toMatch(/^Sign 2 has no modifiers/));
});

describe("a request with several parts", () => {
  it("does them all", async () => {
    const t = talk();
    await t.say("add a minor modifier to sign two and turn on the metronome");
    expect([t.modifiers("Sign 2"), t.app.settings.metro]).toEqual([["minor"], true]);
    await t.say("undo");
    expect([t.modifiers("Sign 2"), t.app.settings.metro]).toEqual([[], false]);
  });

  it.each([
    ["turn on the metronome and add a minor modifier to stop", /a modifier on Stop can be/],
    ["put the congas on sign two and add a minor modifier to sign two", /^I can't do that: a modifier on Sign 2 can be only this one/],
    ["add a minor modifier to sign two and add a minor modifier to sign two", /already has that modifier/],
    ["put that on sign two and add a minor modifier to sign two", /haven't added anything/],
    ["go to play and add a minor modifier to sign two", /while you play/],
    ["undo and add a minor modifier to sign two", /one at a time/],
    ["add a minor modifier to sign two and undo", /one at a time/],
  ])("or none: %s", async (text, reply) => {
    const t = talk();
    expect(await t.onlySays(text)).toMatch(reply);
    expect([t.app.settings.metro, t.state().mode]).toEqual([false, "train"]);
  });

  it("removes and does the rest", async () => {
    const t = talk();
    await t.say("add a minor modifier to sign two");
    await t.say("remove sign two's modifier and turn on the metronome");
    expect([t.modifiers("Sign 2"), t.app.settings.metro]).toEqual([[], true]);
  });

  it("leaves the whole request to the AI when one part doesn't say what the modifier does", async () => {
    const t = talk();
    expect(await t.onlySays("make sign two minor and turn on the metronome")).toBe("AI");
    expect(t.app.settings.metro).toBe(false);
  });

  it("a part can build on the one before it", async () => {
    const t = talk();
    await t.say("put the congas on sign two and add an only this one modifier to sign two");
    expect(t.modifiers("Sign 2")).toEqual(["only this one"]);
    expect(t.sign("Sign 2").intent).toEqual(CONGAS);
  });
});

it("“this sign” is the one in front of the camera", async () => {
  const t = talk();
  expect(await t.onlySays("add a minor modifier to this sign")).toMatch(/Hold it up while you say it/);
  Object.assign(t.app, { shown: { sign: t.sign("Sign 2").id, at: performance.now() } });
  await t.say("add a modifier to the sign I'm showing that makes it minor");
  expect(t.modifiers("Sign 2")).toEqual(["minor"]);
});

it("a mute sign takes the modifiers of a rhythm sign, and a section sign none", async () => {
  const t = talk();
  t.app.updateSign(t.sign("Sign 2").id, { intent: { type: "LAYER_TOGGLE", layer: "drums" } });
  await t.say("add a modifier to sign two that mutes the bass instead");
  expect(t.modifiers("Sign 2")).toEqual(["Mute the bass instead"]);
  t.app.updateSign(t.sign("Sign 1").id, { intent: { type: "PLAY_SECTION", name: "Verse" } });
  expect(await t.onlySays("add a minor modifier to sign one")).toMatch(/^I can't do that: Sign 1 can't have modifiers, because of what it does/);
});

it("an old name still finds the sign", async () => {
  const t = talk();
  await t.say("sign two is called verse");
  await t.say("add a minor modifier to sign two");
  expect(t.modifiers("Verse")).toEqual(["minor"]);
  expect(t.sign("Stop").id).toBe(STOP_ID);
});
