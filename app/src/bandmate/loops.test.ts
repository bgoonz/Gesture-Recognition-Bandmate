// The looper with the real app: signs, Kazoo, layers, sections, the Stop sign and undo.
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Intent } from "../core/intents/intents";
import { talkToApp } from "./talkToApp";

let t: ReturnType<typeof talkToApp>;
let notes: { on: boolean; ch: number; note: number; beat: number; at: number }[];
beforeEach(() => {
  t = talkToApp({ settings: { quant: "bar" } });
  notes = [];
  const { app } = t;
  app.synth.send = ([s, note, v]: number[], at = performance.now()) => {
    if (s >> 4 === 9 || s >> 4 === 8) notes.push({ on: s >> 4 === 9 && v > 0, ch: (s & 15) + 1, note, beat: app.clock.position(at), at });
  };
  app.internalClock.start();
});

const PAD = 1;
const BASS = 3;
/** Time passes until this beat. */
function runTo(beat: number) {
  while (t.app.clock.position() < beat) {
    vi.advanceTimersByTime(10);
    t.app.scheduler.tick();
  }
}
const chord = (degree: number) => t.app.runIntent({ type: "SET_CHORD", degree }, "Sign");
const sign = (intent: Intent) => t.app.runIntent(intent, "Sign");
const caption = () => t.state().caption?.text;
/** The bass plays each chord's root: "0:C 4:G" is C at beat 0 and G at beat 4. */
const ROOTS: Record<number, string> = { 2: "D", 7: "G", 9: "A", 11: "B", 1: "C#", 4: "E", 6: "F#", 0: "C", 5: "F" };
const roots = (from: number, to: number) => notes.filter((n) => n.on && n.ch === BASS && n.beat > from - 0.01 && n.beat < to - 0.01).map((n) => `${+n.beat.toFixed(1)}:${ROOTS[n.note % 12]}`).join(" ");
/** Notes that started and never ended. */
function ringing() {
  const on = new Map<string, boolean>();
  [...notes].sort((a, b) => a.at - b.at).forEach((n) => on.set(`${n.ch} ${n.note}`, n.on));
  return [...on].filter(([, x]) => x).map(([k]) => k);
}
/** I V vi IV in D from bar 2, a bar each, each signed in the bar before. Leaves off in the last of them. */
function playFour() {
  [0, 4, 5, 3].forEach((d, i) => {
    runTo(1 + i * 4);
    chord(d);
  });
  runTo(18);
}

describe("loop that", () => {
  it("repeats what was just played from the next bar, without a gap or a leftover note", () => {
    t.app.updateSettings({ tonic: "D", mode: "major" });
    playFour();
    expect(roots(0, 20)).toBe("4:D 8:A 12:B 16:G");
    sign({ type: "LOOP_THAT" });
    expect(caption()).toBe("Looping 4 bars from the next bar");
    runTo(54);
    expect(roots(20, 52)).toBe("20:D 24:A 28:B 32:G 36:D 40:A 44:B 48:G");
    expect(t.app.engine.chord).toBeNull(); // the loop took over the held chord
    expect(t.state().now.chord).toBe("D");
    expect(t.state().now.sub).toContain("your loop (4 bars)");
    t.app.loops.play([]);
    runTo(62);
    expect(ringing()).toEqual([]);
  });

  it("includes a chord that was signed but still waits for its bar", () => {
    [0, 4].forEach((d, i) => {
      runTo(1 + i * 4);
      chord(d);
    });
    sign({ type: "LOOP_THAT" }); // in the bar of the first chord, right after signing the second
    expect(caption()).toBe("Looping 2 bars from the next bar");
    runTo(26);
    expect(roots(3, 27)).toMatch(/^4:(.+) 8:(.+) 12:\1 16:\2 20:\1 24:\2$/);
  });

  it("also starts on the bar line when changes land right away", () => {
    t.app.updateSettings({ tonic: "D", mode: "major", quant: "none" });
    playFour(); // each a beat late
    expect(roots(0, 20)).toBe("1:D 5:A 9:B 13:G");
    runTo(15);
    sign({ type: "LOOP_THAT" });
    runTo(39);
    // The last chord rings on until the first one comes round, a beat into the bar as it was played.
    expect(roots(20, 39)).toBe("20:G 21:D 25:A 29:B 33:G 37:D");
  });

  it("says why there is nothing to loop", async () => {
    sign({ type: "LOOP_THAT" });
    expect(caption()).toMatch(/^Nothing to loop yet/);
    playFour();
    sign({ type: "LOOP_THAT" });
    sign({ type: "LOOP_THAT" });
    expect(caption()).toBe("That is about to loop already");
    runTo(26);
    expect(await t.say("loop that")).toMatch(/nothing new to add/i);
    await t.say("stop everything");
    await t.say("play a one four five");
    expect(await t.say("loop that")).toMatch(/repeat by themselves/);
  });

  it("follows a new key and tempo, and the bass groove follows it", async () => {
    t.app.updateSettings({ tonic: "D", mode: "major" });
    playFour();
    await t.say("loop that");
    runTo(22);
    await t.say("up a whole step");
    await t.say("tempo 140");
    t.app.player.start("bassGroove");
    runTo(38);
    expect(roots(24, 37)).toBe("24:B 28:C# 32:A 36:E");
    const groove = notes.filter((n) => n.on && n.ch === 5 && Math.abs(n.beat - 28) < 0.05);
    expect(groove.map((n) => ROOTS[n.note % 12])).toEqual(["C#"]);
  });
});

describe("layers", () => {
  beforeEach(() => {
    t.app.updateSettings({ tonic: "D", mode: "major" });
    playFour();
    sign({ type: "LOOP_THAT" });
    runTo(25); // the second bar of the loop
    sign({ type: "PLAY_NOTES", notes: [81], bass: null }); // one high note, from the third bar
    runTo(29);
  });
  const high = (from: number, to: number) => notes.filter((n) => n.on && n.ch === PAD && n.note === 81 && n.beat > from - 0.01 && n.beat < to - 0.01).map((n) => +n.beat.toFixed(1));

  it("come back over the bars they were played over, and go again", async () => {
    sign({ type: "LOOP_THAT" });
    expect(caption()).toBe("Added to the loop: 2 layers from the next bar");
    runTo(62);
    expect(high(28, 61)).toEqual([28, 44, 60]);
    expect(roots(36, 52)).toBe("36:D 40:A 44:B 48:G");
    expect(t.state().now.sub).toContain("your loop (4 bars, 2 layers)");
    expect(await t.say("take off the last layer")).toMatch(/1 left/);
    runTo(80);
    expect(high(64, 80)).toEqual([]);
    expect(roots(68, 80)).toBe("68:D 72:A 76:B");
  });

  it("undo takes back the layer, or the whole loop", async () => {
    await t.say("loop that");
    runTo(40);
    expect(t.app.loops.layers).toHaveLength(2);
    await t.say("undo");
    expect(t.app.loops.layers).toHaveLength(1);
    await t.say("stop the loop");
    expect(t.app.loops.layers).toHaveLength(0);
    await t.say("undo");
    expect(t.app.loops.layers).toHaveLength(1);
  });
});

describe("with the rest of the app", () => {
  beforeEach(() => {
    playFour();
    sign({ type: "LOOP_THAT" });
    runTo(22);
  });
  const looping = () => t.app.loops.layers.length;

  it("the Stop sign pauses it, and it comes back from its start", () => {
    const first = roots(20, 21);
    sign({ type: "PAUSE" });
    expect(looping()).toBe(0);
    runTo(27);
    expect(ringing()).toEqual([]);
    sign({ type: "PAUSE" });
    runTo(30);
    expect(roots(24, 30)).toBe(first.replace("20:", "28:"));
  });

  it("is muted and brought back, by voice or with a sign", async () => {
    expect(await t.say("mute the loop")).toMatch(/^loop muted/i);
    expect(looping()).toBe(0);
    expect(await t.say("bring the loop back")).toMatch(/^loop back/i);
    expect(looping()).toBe(1);
    sign({ type: "LAYER_TOGGLE", layer: "loop" });
    expect(looping()).toBe(0);
    sign({ type: "LAYER_TOGGLE", layer: "loop" });
    expect(looping()).toBe(1);
  });

  it("“the loop” is a chord loop when nothing else loops", async () => {
    await t.say("stop everything");
    await t.say("play a one four five");
    await t.say("mute the loop");
    expect(t.app.progression.current).toBeNull();
    await t.say("bring back the loop");
    expect(t.app.progression.current).toHaveLength(3);
    await t.say("stop the loop");
    expect(t.app.progression.current).toBeNull();
  });

  it("chord off leaves it, and everything else stops it", async () => {
    sign({ type: "CHORD_OFF" });
    expect(looping()).toBe(1);
    sign({ type: "RHYTHM_STOP" });
    expect(looping()).toBe(1);
    sign({ type: "STOP_FOR", what: { type: "PAUSE" }, bars: 2 });
    expect(looping()).toBe(0);
    runTo(34);
    expect(looping()).toBe(1);
    await t.say("drop out for two bars");
    runTo(38);
    expect(looping()).toBe(0);
    runTo(46);
    expect(looping()).toBe(1);
    sign({ type: "STOP_ALL" });
    expect(looping()).toBe(0);
    expect(ringing().filter((k) => k.startsWith("1 "))).toEqual([]);
  });

  it("is saved with a section", async () => {
    await t.say("save this as the verse");
    await t.say("stop the loop");
    await t.say("bring in the congas");
    await t.say("save this as the chorus");
    await t.say("go to the verse");
    expect(looping()).toBe(1);
    await t.say("go to the chorus");
    expect(looping()).toBe(0);
  });

  it("goes on a sign", async () => {
    expect(await t.say("sign one loops what I just played")).toMatch(/^Sign 1: loop what I just played/);
    expect(await t.say("sign two should loop the last four bars")).toMatch(/^Sign 2: loop the last 4 bars/);
    expect(await t.say("sign two mutes the loop")).toMatch(/mute \/ bring back: loop/);
  });

  it("survives a new time signature and a jump of the clock", async () => {
    await t.say("switch to 3/4");
    runTo(40);
    t.app.internalClock.stop();
    t.app.internalClock.start();
    runTo(13);
    expect(looping()).toBe(1);
    expect(notes.filter((n) => n.on && n.ch === BASS).at(-1)!.beat).toBeGreaterThan(6);
    t.app.loops.play([]);
    runTo(20);
    expect(ringing()).toEqual([]);
  });
});

describe("what can be said", () => {
  it.each([
    ["loop that", {}], ["can you loop that please", {}], ["keep that going", {}], ["loop what I just played", {}], ["add that to the loop", {}],
    ["loop the last four bars", { bars: 4 }], ["loop the last 8", { bars: 8 }], ["repeat the last bar", { bars: 1 }],
  ])("%s", async (words, args) => {
    const heard = vi.spyOn(t.app.loops, "loopThat");
    await t.say(words);
    expect(heard).toHaveBeenCalledWith((args as { bars?: number }).bars);
  });
  it("only what fits", async () => expect(await t.say("loop the last forty bars")).toMatch(/1 to 16/));
});

describe("a chord by its notes", () => {
  it("plays exactly those, with the bass that was chosen", () => {
    sign({ type: "PLAY_NOTES", notes: [60, 64, 71], bass: 9 });
    runTo(5);
    const on = (ch: number) => notes.filter((n) => n.on && n.ch === ch).map((n) => n.note);
    expect(on(PAD)).toEqual([60, 64, 71]);
    expect(on(2)).toEqual([60, 64, 71]);
    expect(on(BASS)).toEqual([33]);
    expect(t.state().now.chord).toBe("Cmaj7");
  });
  it("can be paused, saved, looped by the chord loop and undone", async () => {
    t.app.updateSettings({ quant: "none" });
    sign({ type: "PLAY_NOTES", notes: [60, 65, 67] });
    runTo(5);
    await t.say("save this as the verse");
    await t.say("go to the five chord");
    runTo(9);
    await t.say("undo");
    runTo(13);
    expect(t.app.engine.chord).toEqual({ notes: [60, 65, 67] });
    sign({ type: "PAUSE" });
    sign({ type: "PAUSE" });
    runTo(17);
    expect(t.app.engine.chord).toEqual({ notes: [60, 65, 67] });
    await t.say("add my chords");
    sign({ type: "PLAY_NOTES", notes: [60, 65, 67] });
    expect(caption()).toBe("Loop: Csus4");
  });
});
