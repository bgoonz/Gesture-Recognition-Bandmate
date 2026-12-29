import { describe, expect, it } from "vitest";
import type { Hit } from "./hitDetector";
import { hitsIn, mix, play, roomNoise, throughRoom, type SoundName } from "./testing";
import { HitTriggers, mixUps, withoutOddOnes, type HitTrigger } from "./triggers";

const hear = (sound: SoundName, count: number, seed: number, volume = 0.5): Hit[] => {
  const seconds = count * 0.4 + 1;
  return hitsIn(mix(throughRoom(play(Array.from({ length: count }, (_, i) => ({ sound, at: 0.5 + i * 0.4, volume })), seconds, seed)), roomNoise(seconds)));
};
const trigger = (id: string, rest: Partial<HitTrigger> = {}): HitTrigger => ({ id, name: id, intent: { type: "NEXT_SECTION" }, times: 1, sounds: [], pad: null, ...rest });

describe("telling taught sounds apart", () => {
  const rim = trigger("rim", { sounds: hear("rimshot", 8, 21) });
  const clap = trigger("clap", { sounds: hear("clap", 8, 22) });
  const tap = trigger("tap", { sounds: hear("tableTap", 8, 23) });
  const triggers = new HitTriggers();

  it.each([["rimshot", rim], ["clap", clap], ["tableTap", tap]] as const)("%s", (sound, t) => {
    triggers.set({ triggers: [rim, clap, tap], playing: [] });
    const found = hear(sound, 20, 99).map((h) => triggers.match(h)?.id);
    expect(found.filter((x) => x === t.id).length).toBeGreaterThanOrEqual(18);
    expect(found.filter((x) => x && x !== t.id)).toEqual([]);
  });

  it("a rimshot goes off, and the rest of the kit doesn't", () => {
    triggers.set({ triggers: [rim], playing: [] });
    for (const sound of ["kick", "snare", "hat"] as const) expect(hear(sound, 20, 77).filter((h) => triggers.match(h)), sound).toEqual([]);
  });

  it("what normal playing sounds like is left alone", () => {
    const playing = hear("rimshot", 8, 31);
    triggers.set({ triggers: [rim], playing });
    expect(hear("rimshot", 20, 99).filter((h) => triggers.match(h)).length).toBeLessThanOrEqual(8);
    expect(mixUps(rim, playing)).toBeGreaterThan(0.5);
    expect(mixUps(rim, hear("snare", 8, 31))).toBe(0);
  });

  it("much quieter than taught doesn't count", () => {
    triggers.set({ triggers: [clap], playing: [] });
    expect(hear("clap", 8, 3, 0.05).filter((h) => triggers.match(h))).toEqual([]);
  });

  it("a cough between the examples is left out", () => {
    const [odd] = hear("kick", 1, 4);
    expect(withoutOddOnes([...clap.sounds, odd])).toEqual(clap.sounds);
  });
});

describe("going off", () => {
  const times = (t: HitTrigger, at: number[]) => {
    const triggers = new HitTriggers();
    return at.filter((x) => triggers.fires(t, x));
  };
  it("once per hit, but not again right away", () => expect(times(trigger("a"), [0, 100, 1000])).toEqual([0, 1000]));
  it("two quick ones", () => expect(times(trigger("a", { times: 2 }), [0, 1000, 1200, 2500, 3000])).toEqual([1200]));
  it("a roll is not two quick ones", () => expect(times(trigger("a", { times: 2 }), [0, 1000, 1400, 1600, 1800, 2000, 2200])).toEqual([]));

  it("pads, by connection, channel and note", () => {
    const pad = { port: "TD-17", channel: 9, note: 40 };
    const triggers = new HitTriggers();
    triggers.set({ triggers: [trigger("p", { pad })], playing: [] });
    expect(triggers.matchPad(pad)?.id).toBe("p");
    expect(triggers.matchPad({ ...pad, note: 38 })).toBeNull();
    expect(triggers.matchPad({ ...pad, port: "Keys" })).toBeNull();
  });
});
