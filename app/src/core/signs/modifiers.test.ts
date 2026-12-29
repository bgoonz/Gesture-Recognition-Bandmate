import { describe, expect, it } from "vitest";
import { describeIntent, INTENT_CHOICES, type Intent } from "../intents/intents";
import { canTakeBack, changesFor, describeChange, modifiedIntent, modifiersFor, newModifier, type Change } from "./modifiers";
import { changesCalled } from "./modifierNames";
import type { Modifier, Sign } from "./types";

const mod = (id: string, change: Change, shared = true): Modifier => ({ id, change, takes: [], leaving: [], shared });
const sign = (id: string, intent: Intent, modifiers: Modifier[] = []): Sign => ({ id, name: id, intent, variants: [], modifiers });
const minor: Change = { type: "CHORD", to: "minor" };
const congas: Intent = { type: "RHYTHM_TOGGLE", pattern: "congas" };

describe("what a modified sign does", () => {
  it("changes a chord, in the key or by name", () => {
    expect(describeIntent(modifiedIntent({ type: "SET_CHORD", degree: 0 }, minor)!)).toBe("chord I, minor");
    expect(modifiedIntent({ type: "PLAY_CHORD", root: 9, quality: "major" }, minor)).toEqual({ type: "PLAY_CHORD", root: 9, quality: "major", change: "minor" });
  });
  it("plays one rhythm only, or turns a stop into another stop", () => {
    expect(describeIntent(modifiedIntent(congas, { type: "ONLY" })!)).toBe("only congas");
    expect(modifiedIntent({ type: "PAUSE" }, { type: "INSTEAD", intent: { type: "STOP_ALL" } })).toEqual({ type: "STOP_ALL" });
    expect(describeIntent(modifiedIntent({ type: "RHYTHM_STOP" }, { type: "BACK_IN", bars: 4 })!)).toBe("stop rhythms, back in after 4 bars");
  });
  it("means nothing on the wrong kind of sign", () => {
    expect(modifiedIntent(congas, minor)).toBeNull();
    expect(modifiedIntent({ type: "DRONE_TOGGLE" }, { type: "ONLY" })).toBeNull();
    expect(modifiedIntent({ type: "PAUSE" }, minor)).toBeNull();
    expect(modifiedIntent({ type: "PAUSE" }, { type: "INSTEAD", intent: { type: "SET_CHORD", degree: 0 } })).toBeNull();
    expect(modifiedIntent({ type: "STOP_ALL" }, { type: "BACK_IN", bars: 1 })).toBeNull();
  });
  it("only takes back what doing it again undoes", () => {
    expect(canTakeBack(congas)).toBe(true);
    expect(canTakeBack({ type: "SET_SCENE", scene: 1 })).toBe(false);
    expect(canTakeBack({ type: "PAUSE" })).toBe(false);
  });
});

describe("the choices follow what the sign means", () => {
  const offers = (intent: Intent) => changesFor(intent).map(describeChange);
  it("a chord offers its qualities", () => expect(offers({ type: "SET_CHORD", degree: 0 })).toEqual(["swap major / minor", "minor", "major", "augmented", "diminished", "seventh"]));
  it("a stop offers other ways to stop, never chords", () => {
    const back = ["back in after 1 bar", "back in after 2 bars", "back in after 4 bars", "back in after 8 bars"];
    const panic = "stop everything for good (panic)";
    expect(offers({ type: "PAUSE" })).toEqual([...back, "stop only the chord", "stop only the rhythms", panic]);
    expect(offers({ type: "RHYTHM_STOP" })).toEqual([...back, "stop only the chord", panic]);
    expect(offers({ type: "STOP_ALL" })).toEqual(["stop only the chord", "stop only the rhythms"]);
  });
  it("the others offer more of their own kind", () => {
    expect(offers(congas)).toEqual(["only this one", "Shaker instead", "Bass groove instead", "Arpeggio instead", ...["drums", "percussion", "bass", "riff", "chords", "loop"].map((l) => `Mute the ${l} instead`)]);
    expect(offers({ type: "SET_SCENE", scene: 2 })).toEqual([1, 3, 4, 5, 6, 7, 8].map((n) => `Scene ${n} instead`));
    expect(offers({ type: "DRONE_NOTE", note: 0 })).toHaveLength(12);
    expect(offers({ type: "PROGRESSION_TOGGLE", progression: [] }).every((o) => o.startsWith("Loop "))).toBe(true);
    expect(offers({ type: "NONE" })).toEqual([]);
  });
});

describe("which modifiers work on a sign", () => {
  const one = sign("I", { type: "SET_CHORD", degree: 0 }, [mod("a", minor), mod("b", { type: "CHORD", to: "major" }, false), mod("c", { type: "INSTEAD", intent: { type: "SET_CHORD", degree: 5 } })]);
  const four = sign("IV", { type: "SET_CHORD", degree: 3 }, [mod("d", { type: "CHORD", to: "seventh" })]);
  const five = sign("V", { type: "SET_CHORD", degree: 4 }, [mod("e", minor, false)]);
  const beat = sign("beat", congas);
  const signs = [one, four, five, beat];
  const ids = (s: Sign) => modifiersFor(signs, s).map((m) => m.id);

  it("its own, plus shared ones of the same kind; another action is never shared", () => {
    expect(ids(one)).toEqual(["a", "b", "c", "d"]);
    expect(ids(four)).toEqual(["d", "a"]);
    expect(ids(beat)).toEqual([]);
  });
  it("its own version wins over a shared one", () => expect(ids(five)).toEqual(["e", "d"]));
  it("a new one starts with the first change not taken yet", () => {
    expect(newModifier(signs, one)!.change).toEqual({ type: "CHORD", to: "swap" });
    expect(newModifier(signs, beat)).toMatchObject({ change: { type: "ONLY" }, shared: true });
    expect(newModifier(signs, sign("x", { type: "PAUSE" }))).toMatchObject({ change: { type: "BACK_IN", bars: 1 }, shared: true });
    expect(newModifier(signs, sign("x", { type: "SET_SCENE", scene: 1 }))).toMatchObject({ change: { type: "INSTEAD", intent: { type: "SET_SCENE", scene: 2 } }, shared: false });
    expect(newModifier(signs, sign("x", { type: "NONE" }))).toBeNull();
  });
});

describe("modifiers in words", () => {
  const all = [...new Map(INTENT_CHOICES.flatMap((c) => changesFor(c.intent)).map((c) => [describeChange(c), c])).values()];
  it("every change is found by its name on screen", () => {
    for (const c of all) expect([describeChange(c), changesCalled(all, describeChange(c)).map(describeChange)]).toEqual([describeChange(c), [describeChange(c)]]);
  });

  it.each([
    ["that makes it miner", "minor"], ["a seven", "seventh"], ["switch major and minor", "swap major / minor"], ["comes back after eight bars", "back in after 8 bars"], ["back in one bar", "back in after 1 bar"],
    ["only stops the rhythms", "stop only the rhythms"], ["scene three instead", "Scene 3 instead"], ["just this one", "only this one"], ["panic", "stop everything for good (panic)"], ["the c sharp drone", "C# drone instead"],
  ])("%s", (words, name) => expect(changesCalled(all, words).map(describeChange)).toEqual([name]));

  it.each(["purple", "", "back in after three bars"])("“%s” is none of them", (words) => expect(changesCalled(all, words)).toEqual([]));
});
