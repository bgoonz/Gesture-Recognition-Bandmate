import { describe, expect, it } from "vitest";
import { CHOICE_MENUS, INTENT_CHOICES, type Intent } from "../intents/intents";
import type { Section } from "../music/playing";
import { ACTION_KINDS, actionKind, shortAction, signsByKind } from "./kinds";
import { findSign } from "./names";
import { existingFor, suggestedIntent, suggestedSign, SUGGESTIONS } from "./suggested";
import { ONE_HAND, restSign, sampleCount, stopSign, type Sign } from "./types";

const suggestion = (id: string) => SUGGESTIONS.find((s) => s.id === id)!;
const verse = { id: "1", name: "Verse" } as Section;

describe("suggested signs", () => {
  it("are never recorded: the player does that", () => {
    for (const s of SUGGESTIONS) expect(sampleCount(suggestedSign(s, [verse])), s.name).toBe(0);
  });

  it("numbers are the chords of the key, and answer to “sign one” too", () => {
    const signs = SUGGESTIONS.filter((s) => s.id.startsWith("number")).map((s) => suggestedSign(s, []));
    expect(signs.map((s) => s.intent)).toEqual([0, 1, 2, 3, 4].map((degree) => ({ type: "SET_CHORD", degree })));
    expect([findSign(signs, "three")?.name, findSign(signs, "sign three")?.name]).toEqual(["Three", "Three"]);
  });

  it("each has a drawing of one hand", () => {
    for (const s of SUGGESTIONS) {
      expect(s.picture, s.name).toHaveLength(ONE_HAND);
      expect(s.picture.every(Number.isFinite), s.name).toBe(true);
    }
  });

  it("every action it fills in can be picked in the editor", () => {
    for (const { intent, name } of SUGGESTIONS.filter((s) => !s.builtIn && s.intent.type !== "PLAY_SECTION")) expect(INTENT_CHOICES.map((c) => c.intent), name).toContainEqual(intent);
  });

  it("the fist is for the built-in Stop, and the others know when they were added", () => {
    const signs = [restSign(), stopSign()];
    expect(existingFor(suggestion("fist"), signs)?.id).toBe("stop");
    expect(existingFor(suggestion("number-1"), signs)).toBeUndefined();
    expect(existingFor(suggestion("number-1"), [...signs, suggestedSign(suggestion("number-1"), [])])?.name).toBe("One");
  });

  it("hand to head goes to the section saved last, or does nothing yet", () => {
    expect(suggestedIntent(suggestion("hand-to-head"), [{ ...verse, name: "Intro" }, verse])).toEqual({ type: "PLAY_SECTION", name: "Verse" });
    expect(suggestedSign(suggestion("hand-to-head"), []).intent).toEqual({ type: "NONE" });
  });
});

describe("kinds of action", () => {
  const D = { tonic: "D", mode: "major", sevenths: false } as const;

  it("every choice is found again under its own kind", () => {
    expect(ACTION_KINDS.map((k) => k.id).sort()).toEqual(Object.keys(CHOICE_MENUS).sort());
    for (const [kind, groups] of Object.entries(CHOICE_MENUS)) for (const c of groups.flatMap((g) => g.choices)) expect(actionKind(c.intent), c.label).toBe(kind);
  });

  it.each<[Intent, string]>([
    [{ type: "SET_CHORD", degree: 3 }, "IV, G"],
    [{ type: "SET_CHORD", degree: 1 }, "ii, Em"],
    [{ type: "PLAY_CHORD", root: 11, quality: "minor" }, "Bm"],
    [{ type: "RHYTHM_TOGGLE", pattern: "congas" }, "Congas"],
    [{ type: "LOUDNESS", by: -25 }, "Quieter"],
    [{ type: "PLAY_SECTION", name: "Verse" }, "Verse"],
  ])("%j is %s", (intent, text) => expect(shortAction(intent, D)).toBe(text));

  it("groups the recorded signs, chords in order", () => {
    const sign = (name: string, intent: Intent, recorded = true): Sign => ({ id: name, name, intent, variants: [{ id: "v", samples: recorded ? [[1]] : [] }] });
    const signs = [sign("five", { type: "SET_CHORD", degree: 4 }), sign("shaker", { type: "RHYTHM_TOGGLE", pattern: "shaker" }), sign("one", { type: "SET_CHORD", degree: 0 }), sign("not yet", { type: "SET_CHORD", degree: 2 }, false), sign("nothing", { type: "NONE" })];
    expect(signsByKind([restSign(), ...signs]).map((g) => [g.heading, g.signs.map((s) => s.name)])).toEqual([["Chords", ["one", "five"]], ["Rhythms", ["shaker"]], ["Other", ["nothing"]]]);
  });
});
