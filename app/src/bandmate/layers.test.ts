// Layers and sections with the real app: muting, loudness, saving and going to a section, and
// signs that do these.
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Part } from "../core/rhythm/part";
import { talkToApp } from "./talkToApp";

type Talk = ReturnType<typeof talkToApp>;
let t: Talk;
beforeEach(() => {
  t = talkToApp();
});

const bass = (id: string, name = "Funk bass"): Part => ({ id, name, kind: "bass", meter: "4/4", code: 'n("0 ~ 4 ~")', request: "a funk bass" });
/** What plays, in a few words. */
const plays = ({ app }: Talk) => {
  const p = app.playing();
  return p ? [...p.rhythms, ...p.parts.map((x) => x.name), ...(p.progression ? [`loop of ${p.progression.length}`] : []), ...(p.drone ? ["drone"] : [])].join(", ") : "nothing";
};
const signDoes = ({ app }: Talk, name: string) => app.runIntent(app.signs.find((s) => s.name === name)!.intent, name);

describe("muting a layer", () => {
  it("brings back the bass that was playing, not another one", async () => {
    t.app.playPart(bass("b"), "test");
    await t.say("bring in the congas");
    expect(await t.say("mute the bass")).toMatch(/^bass muted/i);
    expect(plays(t)).toBe("congas");
    expect(await t.say("bring back the bass")).toMatch(/^bass back/i);
    expect(plays(t)).toBe("congas, Funk bass");
  });

  it("also after it was stopped in other words", async () => {
    t.app.playPart(bass("b"), "test");
    await t.say("kill the bass");
    expect(plays(t)).toBe("nothing");
    await t.say("bring the bass back in");
    expect(plays(t)).toBe("Funk bass");
  });

  it("starts the built-in bass when there was none", async () => {
    await t.say("bring back the bass");
    expect(plays(t)).toBe("bassGroove");
    expect(await t.say("unmute the bass")).toMatch(/already playing/);
  });

  it("the drums are everything a percussionist plays", async () => {
    await t.say("give me a drum beat with kick and snare");
    await t.say("bring in the congas");
    t.app.playPart(bass("b"), "test");
    await t.say("mute the drums");
    expect(plays(t)).toBe("Funk bass");
    await t.say("bring the drums back in");
    expect(plays(t)).toBe("congas, drums (kick, snare), Funk bass");
  });

  it("the chords come back as the loop they were", async () => {
    await t.say("play a one four five");
    await t.say("mute the chords");
    expect(plays(t)).toBe("nothing");
    await t.say("bring the chords back");
    expect(plays(t)).toBe("loop of 3");
  });

  it("can be undone, and says so when there is nothing to mute", async () => {
    expect(await t.say("mute the riff")).toMatch(/isn't playing/);
    t.app.playPart(bass("b"), "test");
    await t.say("mute the bass");
    await t.say("undo");
    expect(plays(t)).toBe("Funk bass");
  });
});

describe("a sign for a layer", () => {
  it("mutes and brings back whatever that layer plays", async () => {
    expect(await t.say("sign two mutes the bass")).toMatch(/mute \/ bring back: bass/);
    t.app.playPart(bass("b"), "test");
    signDoes(t, "Sign 2");
    expect(plays(t)).toBe("nothing");
    signDoes(t, "Sign 2");
    expect(plays(t)).toBe("Funk bass");
    t.app.playPart(bass("c", "Slap bass"), "test");
    signDoes(t, "Sign 2");
    signDoes(t, "Sign 2");
    expect(plays(t)).toBe("Slap bass");
  });

  it("“the bass” is the written one when that is what plays", async () => {
    t.app.playPart(bass("b"), "test");
    expect(await t.say("put the bass on sign one")).toMatch(/mute \/ bring back: bass/);
    await t.say("kill the bass");
    expect(await t.say("put the bass on sign one")).toMatch(/bass groove/);
  });

  it("takes what was just done", async () => {
    t.app.playPart(bass("b"), "test");
    await t.say("mute the bass");
    expect(await t.say("put that on sign two")).toMatch(/mute \/ bring back: bass/);
  });
});

describe("how loud a layer is", () => {
  it("is nudged, set and undone", async () => {
    await t.say("make the bass a bit quieter");
    expect(t.app.player.levels).toMatchObject({ bass: 85, drums: 100 });
    await t.say("drums up");
    expect(t.app.player.levels).toMatchObject({ drums: 125, percussion: 125 });
    expect(await t.say("bass at 60 percent")).toBe("bass at 60%");
    await t.say("undo");
    expect(t.app.player.levels.bass).toBe(85);
  });

  it("starts fresh with a new layer, and stays when a layer is rewritten", async () => {
    await t.say("give me a drum beat with kick and snare");
    await t.say("drums down");
    await t.say("add a cowbell");
    expect(t.app.player.levels.drums).toBe(75);
    await t.say("stop everything");
    await t.say("give me a drum beat with kick and snare");
    expect(t.app.player.levels.drums).toBe(100);
  });
});

describe("sections of the song", () => {
  const verseAndChorus = async () => {
    await t.say("bring in the congas");
    await t.say("play a one four five");
    expect(await t.say("save this as the verse")).toMatch(/^saved Verse/i);
    t.app.playPart(bass("b"), "test");
    await t.say("stop the congas");
    await t.say("play a one five six four");
    await t.say("drone on");
    await t.say("this is the chorus");
  };

  it("each plays what was saved and nothing else", async () => {
    await verseAndChorus();
    expect(plays(t)).toBe("Funk bass, loop of 4, drone");
    expect(await t.say("go back to the verse")).toMatch(/^Verse from the next bar/);
    expect(plays(t)).toBe("congas, loop of 3");
    await t.say("take it to the chorus");
    expect(plays(t)).toBe("Funk bass, loop of 4, drone");
  });

  it("remembers loudness and time signature", async () => {
    await t.say("give me a drum beat with kick and snare");
    await t.say("switch to 6/8");
    await t.say("save this as the bridge");
    await t.say("switch to 4/4");
    await t.say("go to the bridge");
    expect(t.app.settings.meter).toBe("6/8");
    await t.say("undo");
    expect(t.app.settings.meter).toBe("4/4");
  });

  it("going to one, saving one and saving over one can be undone", async () => {
    await verseAndChorus();
    await t.say("go to the verse");
    await t.say("undo");
    expect(plays(t)).toBe("Funk bass, loop of 4, drone");
    expect(await t.say("save this as the verse")).toMatch(/^saved over Verse/i);
    expect(await t.say("undo")).toBe("section Verse is back the way it was");
    await t.say("go to the verse");
    expect(plays(t)).toBe("congas, loop of 3");
    await t.say("save this as the outro");
    expect(await t.say("undo")).toBe("section Outro is no longer saved");
  });

  it("explains what is missing", async () => {
    expect(await t.say("go to the chorus")).toMatch(/no section called chorus yet.*save this as the chorus/);
    expect(await t.say("save this as the chorus")).toMatch(/nothing is playing/);
    await t.say("bring in the congas");
    await t.say("save this as the verse");
    expect(await t.say("go to the chorus")).toMatch(/you have Verse/);
  });

  it("any name works once it is saved, and a new name leaves the old one working", async () => {
    await t.say("bring in the congas");
    await t.say("save this as big finish");
    await t.say("stop everything");
    await t.say("go to the big finish");
    expect(plays(t)).toBe("congas");
    await t.say("rename the section big finish to finale");
    expect(t.app.sections.all().map((s) => s.name)).toEqual(["Finale"]);
    await t.say("stop everything");
    await t.say("play the big finish");
    expect(plays(t)).toBe("congas");
  });

  it("a sign goes to one, also after it was saved again", async () => {
    await verseAndChorus();
    expect(await t.say("put the verse on sign one")).toMatch(/section: Verse/);
    expect(await t.say("sign two goes to the chorus")).toMatch(/section: Chorus/);
    signDoes(t, "Sign 1");
    expect(plays(t)).toBe("congas, loop of 3");
    await t.say("bring in the shaker");
    await t.say("save this as the verse");
    signDoes(t, "Sign 2");
    signDoes(t, "Sign 1");
    expect(plays(t)).toBe("shaker, congas, loop of 3");
  });

  it("work in Play, where signs can't be changed", async () => {
    await t.say("bring in the congas");
    t.app.setMode("play");
    await t.say("save this as the chorus");
    await t.say("stop everything");
    await t.say("go to the chorus");
    expect(plays(t)).toBe("congas");
  });
});

describe("kept parts", () => {
  it("get a name while they are kept, or later", async () => {
    t.app.playPart(bass("b"), "test");
    await t.say("give me a drum beat with kick and snare");
    await t.say("keep this bass line as slap");
    expect(t.app.keptParts().map((p) => p.name)).toEqual(["Slap"]);
    await t.say("rename slap to rubber");
    expect(t.app.keptParts().map((p) => p.name)).toEqual(["Rubber"]);
    expect(await t.say("undo")).toMatch(/called "Slap" again/);
    expect(await t.say("rename the part wobble to rubber")).toMatch(/no kept part or section called wobble/);
  });
});

describe("“this sign”", () => {
  it("is the one shown to the camera a moment ago", async () => {
    expect(await t.say("put the congas on this sign")).toMatch(/Hold it up while you say it/);
    Object.assign(t.app, { shown: { sign: t.app.signs.find((s) => s.name === "Sign 2")!.id, at: performance.now() } });
    expect(await t.say("put the congas on the sign I'm showing")).toMatch(/^Sign 2: .*congas/);
    await t.say("call this sign groove");
    expect(t.app.signs.some((s) => s.name === "Groove")).toBe(true);
  });
});

describe("swing", () => {
  it("goes on, up, off, and only where it can be heard", async () => {
    await t.say("make it swing");
    expect(t.app.settings.swing).toBe(60);
    await t.say("more swing");
    expect(t.app.settings.swing).toBe(80);
    await t.say("play it straight");
    expect(t.app.settings.swing).toBe(0);
    await t.say("a lot of swing");
    expect(t.app.settings.swing).toBe(100);
    await t.say("switch to 6/8");
    expect(await t.say("add some swing")).toMatch(/swing is for 4\/4, 3\/4 and 5\/4, and this is 6\/8/);
  });
});

describe("with the clock running", () => {
  /** Notes sent, by when they sound, in beats from the start. */
  function listen() {
    const { app } = t;
    const notes: { ch: number; note: number; beat: number }[] = [];
    app.synth.send = (b: number[], at = performance.now()) => void ((b[0] & 0xf0) === 0x90 && notes.push({ ch: (b[0] & 0x0f) + 1, note: b[1], beat: app.clock.position(at) }));
    app.internalClock.start();
    return {
      notes,
      run(beats: number) {
        const until = performance.now() + (beats * 60000) / app.settings.bpm;
        while (performance.now() < until) {
          vi.advanceTimersByTime(10);
          app.scheduler.tick();
        }
      },
    };
  }

  it("a section comes in on the bar line, all at once, even when changes land right away", async () => {
    t.app.updateSettings({ quant: "none" });
    const band = listen();
    await t.say("bring in the congas");
    await t.say("play a one four five");
    band.run(5);
    await t.say("save this as the verse");
    await t.say("stop the congas");
    await t.say("stop the progression");
    t.app.playPart(bass("b"), "test");
    await t.say("drone on");
    band.run(4); // now a beat into the third bar
    await t.say("go to the verse");
    band.run(6.5);
    const after = band.notes.filter((n) => n.beat >= 9.1);
    const first = (ch: number) => after.find((n) => n.ch === ch)?.beat;
    expect(first(10)).toBeCloseTo(12, 1);
    expect(first(1)).toBeCloseTo(12, 1);
    expect(after.filter((n) => n.ch === 5 && n.beat > 11.99)).toEqual([]); // the bass line has stopped
    expect(t.app.droneOn).toBe(false);
  });

  it("the raised hand turns the newest layer, and it alone", async () => {
    await t.say("raising my hand controls the newest layer");
    await t.say("give me a drum beat with kick and snare");
    t.app.playPart(bass("b"), "test");
    const steer = (height: number, now: number) => (t.app as unknown as { steerKnobs(...a: unknown[]): void }).steerKnobs({ id: "s" }, { height, tilt: 0 }, now);
    steer(0.5, 1000);
    steer(0.4, 1100);
    expect(t.app.player.levels.bass).toBeLessThan(80);
    expect(t.app.player.levels.drums).toBe(100);
    expect(t.app.macroVals).toEqual([64, 64, 50, 40]);
  });
});
