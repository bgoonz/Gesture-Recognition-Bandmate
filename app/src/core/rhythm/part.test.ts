import { describe, expect, it } from "vitest";
import { InternalClock } from "../clock/internalClock";
import { METERS, METER_BEATS, type Meter } from "../music/meter";
import { chordScale } from "../music/theory";
import { INSTRUMENTS } from "../strudel/drums";
import { drumPart, findKept, inMeter, parsePart, partEvents, upgradePart, type Part } from "./part";
import { PatternPlayer } from "./player";

const ctx = { id: "p1", meter: "4/4" as const, request: "give me a funky bass line" };
const bass = (over: object = {}) => parsePart({ kind: "bass", name: "sparse funk", code: 'n("0 _ ~ ~ ~ ~ 2 ~ ~ ~ ~ ~ ~ ~ 4 ~")', ...over }, ctx);
const drums = (code: string) => parsePart({ kind: "drums", name: "beat", code }, ctx);
/** "sound@16th" for one bar. */
const bar = (p: Part, meter: Meter, k = 0) => {
  const steps = METER_BEATS[meter] * 4;
  return Array.from({ length: steps }, (_, s) => partEvents(p, k * steps + s, meter).map((e) => `${e.sound ?? e.n}@${+(s + e.offset).toFixed(2)}`)).flat();
};

describe("parts", () => {
  it("refuses what can't be played, with a reason", () => {
    expect(() => bass({ kind: "vocals" })).toThrow("kind must be");
    expect(() => bass({ code: 's("bd")' })).toThrow("n(...)");
    expect(() => bass({ code: 'n("90")' })).toThrow("scale steps");
    expect(() => drums('s("gong")')).toThrow("no sound called gong");
    expect(() => drums('s("~")')).toThrow("silent");
    expect(() => drums('s("[[hh*64]*64]*64")')).toThrow("too many");
  }, 30_000); // loads Strudel first: slow on a busy laptop

  it("changes over bars, and keeps triplets off the grid", () => {
    expect([0, 1].map((k) => bar(drums('s("bd <sd cp>")'), "4/4", k))).toEqual([["bd@0", "sd@8"], ["bd@0", "cp@8"]]);
    expect(bar(drums('s("[hh hh hh] ~ ~ ~")'), "4/4")).toEqual(["hh@0", "hh@1.33", "hh@2.67"]);
  });

  it("is cut to fit another time signature, and comes round again in a longer one", () => {
    const p = drums('s("bd sd hh cp")');
    expect(bar(p, "3/4")).toEqual(["bd@0", "sd@4", "hh@8"]);
    expect(bar(p, "5/4")).toEqual(["bd@0", "sd@4", "hh@8", "cp@12", "bd@16"]);
  });

  it("a plain beat works for every instrument in every time signature", () => {
    for (const m of METERS) for (const i of INSTRUMENTS) {
      const p = drumPart([i], { ...ctx, meter: m });
      expect(() => parsePart({ ...p }, { ...ctx, meter: m }), `${i} in ${m}: ${p.code}`).not.toThrow();
    }
    const kit = drumPart(["snare", "kick"], ctx);
    expect(kit.name).toBe("drums (kick, snare)");
    expect(bar(kit, "4/4").sort()).toEqual(["bd@0", "bd@10", "bd@8", "sd@12", "sd@4"]);
    expect(bar(inMeter(kit, "3/4"), "3/4").sort()).toEqual(["bd@0", "sd@4", "sd@8"]);
  }, 30_000); // hundreds of patterns: slow on a busy laptop

  it("parts saved in the old format still play", () => {
    const old = { id: "o", name: "old", kind: "bass" as const, meter: "4/4" as const, bars: 2, request: "", notes: [{ bar: 1, step: 1, length: 2, velocity: 90, tone: 1 }, { bar: 2, step: 5, length: 1, velocity: 90, tone: 5 }] };
    const p = upgradePart(old);
    expect([0, 1].map((k) => bar(p, "4/4", k))).toEqual([["0@0"], ["4@4"]]);
    expect(partEvents(p, 0, "4/4")[0].length).toBe(2);
  });

  it("is in key on every chord", () => {
    expect([0, 2, 4, 7].map((n) => chordScale("major", 1, n))).toEqual([0, 3, 7, 12]); // ii: minor third
    expect([0, 2, 4].map((n) => chordScale("major", 0, n))).toEqual([0, 4, 7]);
  });

  it("starts on the bar, follows the chord and replaces the bass groove", () => {
    let t = 0;
    const clock = new InternalClock({ bpm: 120, now: () => t });
    clock.start();
    const sent: { b: number[]; at: number }[] = [];
    let degree = 0;
    const p = new PatternPlayer({
      out: { send: (b, at = t) => void sent.push({ b, at }) }, clock, now: () => t,
      chord: () => ({ rootPc: degree === 0 ? 0 : 2, voicing: [60, 64, 67], scale: (n) => chordScale("major", degree, n) }),
    });
    const run = (to: number) => { for (; t < to; t += 10) p.tick(); };
    p.start("bassGroove");
    run(2500);
    p.startPart(bass());
    expect(p.isOn("bassGroove")).toBe(false);
    run(5840);
    degree = 1;
    run(7900);
    const on = (from: number, to: number) => sent.filter((x) => x.b[0] === 0x94 && x.at >= from && x.at < to).map((x) => x.b[1]);
    expect(on(4000, 6000)).toEqual([48, 52, 55]); // C E G
    expect(on(6000, 8000)).toEqual([50, 53, 57]); // D F A
    p.stopParts("bass");
    run(8500);
    expect(p.parts()).toEqual([]);
  });
});

describe("layers", () => {
  it("killing the drums leaves the bass playing; a new time signature rewrites a plain beat on the bar", () => {
    let t = 0;
    const clock = new InternalClock({ bpm: 120, now: () => t });
    clock.start();
    const sent: { b: number[]; at: number }[] = [];
    const p = new PatternPlayer({ out: { send: (b, at = t) => void sent.push({ b, at }) }, clock, now: () => t, chord: () => ({ rootPc: 0, voicing: [60], scale: (n) => chordScale("major", 0, n) }) });
    const run = (to: number) => { for (; t < to; t += 10) p.tick(); };
    const ons = (ch: number, from: number, to: number) => sent.filter((x) => x.b[0] === (0x90 | ch) && x.at >= from && x.at < to);
    run(100);
    p.startPart(drumPart(["kick"], { ...ctx, id: "d1" }));
    p.startPart(bass());
    run(3900);
    expect(ons(9, 2000, 4000).map((x) => Math.round(x.at))).toEqual([2000, 3000, 3250]);
    p.setMeter("3/4"); // takes over at 4000 or, if that bar has gone out, the next
    run(8900);
    expect(p.currentMeter).toBe("3/4");
    expect(p.parts().find((x) => x.kind === "drums")?.meter).toBe("3/4");
    p.stopParts("drums");
    run(14000);
    expect(ons(9, 11000, 14000)).toEqual([]);
    expect(ons(4, 11000, 14000).length).toBeGreaterThan(2);
  });

  it("a panic drops notes waiting between 16ths", () => {
    let t = 0;
    const clock = new InternalClock({ bpm: 60, now: () => t });
    clock.start();
    const sent: number[][] = [];
    const p = new PatternPlayer({ out: { send: (b) => void sent.push(b) }, clock, now: () => t, chord: () => null });
    p.startPart(drums('s("[hh hh hh] ~ ~ ~")'));
    for (; t < 4300; t += 10) p.tick(); // the second triplet is due at 4333
    p.stopAll();
    const before = sent.length;
    for (; t < 6000; t += 10) p.tick();
    expect(sent.length).toBe(before);
  });
});

describe("kept parts", () => {
  const kept: Part[] = [bass(), { ...bass(), id: "p2", kind: "riff", name: "bright hook", request: "play a happy riff" }];
  it("finds one by what was asked, unless something new is wanted", () => {
    expect(findKept(kept, "give me a funky bass line")?.id).toBe("p1");
    expect(findKept(kept, "play that sparse bass")?.id).toBe("p1");
    expect(findKept(kept, "a happy riff please")?.id).toBe("p2");
    expect(findKept(kept, "a slow bass line")).toBeUndefined();
    expect(findKept(kept, "from scratch, a funky bass line")).toBeUndefined();
    expect(findKept(kept, "make it darker")).toBeUndefined();
  });
});
