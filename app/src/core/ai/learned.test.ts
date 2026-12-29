import { describe, expect, it } from "vitest";
import type { Call } from "../controls/calls";
import { accept, canLearn, decline, forget, NO_LESSONS, offer, recall, withdraw, type Lessons } from "./learned";

const c = (name: string, args: Call["args"] = {}): Call => ({ name, args });
const LOUDER = [c("set_knob", { knob: "Intensity", change: 25 })];

describe("what can be learned", () => {
  it.each<[string, Call[]]>([
    ["thicken it up", LOUDER],
    ["make it moodier", [c("set_knob", { knob: "Brightness", change: -25 })]],
    ["give me a chill tempo", [c("set_tempo", { bpm: 80 })]],
    ["go up to 120", [c("set_tempo", { bpm: 120 })]],
    ["take us to the key of g", [c("set_key", { tonic: "G" })]],
    ["hush now everybody", [c("stop_all")]],
  ])("%s", (text, calls) => expect(canLearn(text, calls)).toBe(true));

  it.each<[string, string, Call[]]>([
    ["points at something", "make that one bigger", LOUDER],
    ["points back", "same as last time", LOUDER],
    ["is a step, but led to an amount", "a touch faster", [c("set_tempo", { bpm: 95 })]],
    ["depends on the key", "go to the relative minor", [c("set_key", { tonic: "B", mode: "minor" })]],
    ["writes music", "a funky drum groove", [c("play_part", { kind: "drums", code: "…" })]],
    ["is about one sign", "call my fist boom", [c("rename_sign", { sign: "Sign 1", name: "Boom" })]],
    ["is one word", "vibes", LOUDER],
    ["did nothing", "thicken it up", []],
  ])("not when it %s: %s", (_, text, calls) => expect(canLearn(text, calls)).toBe(false));
});

describe("learning", () => {
  const offered = offer(NO_LESSONS, "Can you thicken it up, please?", LOUDER, "Intensity up");
  const [{ key }] = offered.offers;

  it("does nothing until the offer is accepted, and then knows the words however politely they are said", () => {
    expect(recall(offered, "thicken it up")).toBeNull();
    const learned = accept(offered, key);
    expect(learned.offers).toEqual([]);
    for (const said of ["thicken it up", "Thicken it up!", "okay could you thicken it up"]) expect(recall(learned, said)).toEqual(LOUDER);
    expect(recall(learned, "thicken it up a lot")).toBeNull();
    expect(recall(forget(learned, key), "thicken it up")).toBeNull();
  });

  it("says what it does each time, not how far it went this time", () => {
    expect(offer(NO_LESSONS, "thicken it up", LOUDER, "Intensity 70%").offers[0].reply).toBe("Intensity up");
    expect(offer(NO_LESSONS, "bring the hand drums", [c("rhythm", { pattern: "congas", on: true })], "Congas from the next bar").offers[0].reply).toBe("Congas from the next bar");
  });

  it("doesn't offer the same words twice, or ones that were turned down", () => {
    expect(offer(offered, "thicken it up", LOUDER, "").offers).toHaveLength(1);
    expect(offer(accept(offered, key), "thicken it up", LOUDER, "").offers).toEqual([]);
    expect(offer(decline(offered, key), "thicken it up", LOUDER, "").offers).toEqual([]);
  });

  it("offers them again another time when they were only undone", () => {
    const l = withdraw(offered, key);
    expect(l.offers).toEqual([]);
    expect(offer(l, "thicken it up", LOUDER, "").offers).toHaveLength(1);
  });

  it("keeps the newest few offers", () => {
    const many = Array.from({ length: 9 }).reduce<Lessons>((l, _, i) => offer(l, `thicken it number ${i}`, LOUDER, ""), NO_LESSONS);
    expect(many.offers).toHaveLength(5);
    expect(many.offers[0].text).toBe("thicken it number 8");
  });
});
