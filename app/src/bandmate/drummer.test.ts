// Hits and the tempo, with the real app but no microphone.
import { beforeEach, describe, expect, it } from "vitest";
import type { HitTrigger } from "../core/drummer/triggers";
import { useAppStore } from "../state/store";
import { talkToApp } from "./talkToApp";

let t: ReturnType<typeof talkToApp>;
beforeEach(() => {
  t = talkToApp();
});
const rimshot = (intent: HitTrigger["intent"]): HitTrigger => ({ id: "h", name: "Rimshot", intent, times: 1, sounds: [], pad: null });

describe("a hit for the next section", () => {
  it("goes through the saved sections in order, and starts over after a full stop", async () => {
    useAppStore.setState({ mode: "play" });
    await t.say("bring in the congas");
    await t.say("save this as the verse");
    await t.say("bring in the shaker");
    await t.say("save this as the chorus");
    const next = () => {
      t.app.runHit(rimshot({ type: "NEXT_SECTION" }));
      return useAppStore.getState().caption?.text;
    };
    expect([next(), next(), next()]).toEqual(["Next: Verse", "Next: Chorus", "Next: Verse"].map((x) => expect.stringMatching(new RegExp(x, "i"))));
    t.app.panic();
    expect(next()).toMatch(/verse/i);
  });

  it("without sections it says how to save one; in Train it does nothing", () => {
    useAppStore.setState({ mode: "play", caption: null });
    t.app.runHit(rimshot({ type: "NEXT_SECTION" }));
    expect(useAppStore.getState().caption?.text).toMatch(/save this as/);
    useAppStore.setState({ mode: "train" });
    t.app.runHit(rimshot({ type: "RHYTHM_TOGGLE", pattern: "congas" }));
    expect(t.app.playing()).toBeNull();
  });
});

describe("the tempo that follows the drummer", () => {
  it("is shown and kept, and other settings don't push the clock back to it", () => {
    t.app.updateSettings({ followTempo: true });
    t.app.internalClock.setBpm(103.4);
    t.app.tempoFollowed(103.4);
    expect(t.app.settings.bpm).toBe(103);
    t.app.updateSettings({ sevenths: true });
    expect(t.app.internalClock.bpm).toBe(103.4);
  });

  it("a tempo set by hand wins, and turning it off lands on the tempo shown", () => {
    t.app.updateSettings({ followTempo: true });
    t.app.updateSettings({ bpm: 140 });
    expect(t.app.internalClock.bpm).toBe(140);
    expect(t.app.drummer.follower.bpm).toBe(140);
    t.app.internalClock.setBpm(131.6);
    t.app.tempoFollowed(131.6);
    t.app.updateSettings({ followTempo: false });
    expect(t.app.internalClock.bpm).toBe(132);
  });
});
