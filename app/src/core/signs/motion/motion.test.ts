import { describe, expect, it } from "vitest";
import { SignClassifier } from "../classifier";
import { handFeature } from "../features";
import { GestureGate, MotionMeter } from "../gate";
import { REST_ID, type Sign } from "../types";
import { checkMovement } from "./checks";
import { MotionClassifier } from "./classifier";
import { dtw } from "./dtw";
import { shapeOf } from "./frames";
import { MotionSpotter } from "./spotter";
import { HandTracks } from "./tracks";
import { CIRCLE, handAt, OPEN_UP, readings, STILL, strokes, SWIPE_OUT, SWIPE_UP, take, TWIST, type MoveOptions, type Path } from "./testing";

const takes = (path: Path, n = 6, o: MoveOptions = {}) =>
  Array.from({ length: n }, (_, i) => take(path, { ms: 400 + 30 * (i % 3), x: 0.3 + 0.05 * i, y: 0.5 + 0.02 * i, size: 0.07 + 0.005 * i, seed: i + 1, warp: 0.85 + 0.1 * (i % 3), ...o }));
const moving = (id: string, path: Path, o?: MoveOptions): Sign => ({ id, name: id, intent: { type: "CHORD_OFF" }, variants: [{ id: "m", samples: [], takes: takes(path, 6, o) }] });
const drumming = (ms = 8000): Sign => ({
  id: REST_ID,
  name: "Just playing",
  intent: { type: "NONE" },
  variants: [{ id: "v1", samples: [], takes: [take(strokes(3, ms), { ms, seed: 9, noise: 0.08 }), take(strokes(5, ms), { ms, seed: 10, noise: 0.08, hand: "Left" })] }],
});

describe("dtw", () => {
  it("is zero for the same movement, small for a slower middle, large for another movement", () => {
    const a = shapeOf(take(SWIPE_OUT, { noise: 0 }).frames, "Right");
    const warped = shapeOf(take(SWIPE_OUT, { noise: 0, warp: 1.4 }).frames, "Right");
    const other = shapeOf(take(SWIPE_UP, { noise: 0 }).frames, "Right");
    expect(dtw(a.points, a.points)).toBe(0);
    expect(dtw(a.points, warped.points)).toBeLessThan(0.5);
    expect(dtw(a.points, other.points)).toBeGreaterThan(1.2);
  });
});

describe("MotionClassifier", () => {
  const c = new MotionClassifier();
  c.setSigns([drumming(), moving("swipe", SWIPE_OUT), moving("circle", CIRCLE), moving("open", OPEN_UP), moving("twist", TWIST)]);

  it("knows each movement wherever, however big and with either hand", () => {
    const at = (path: Path, o: MoveOptions) => c.match(take(path, { seed: 77, ...o }).frames, o.hand ?? "Right")?.sign.id;
    expect(at(SWIPE_OUT, { x: 0.6, size: 0.1, ms: 500 })).toBe("swipe");
    expect(at(SWIPE_OUT, { hand: "Left", x: 0.7 })).toBe("swipe");
    expect(at(CIRCLE, { y: 0.3, ms: 380 })).toBe("circle");
    expect(at(OPEN_UP, { size: 0.06 })).toBe("open");
    expect(at(TWIST, {})).toBe("twist");
  });

  it("ignores stillness, other movements and drumming", () => {
    expect(c.match(take(STILL, { ms: 600 }).frames, "Right")).toBeNull();
    expect(c.match(take(SWIPE_UP).frames, "Right")).toBeNull();
    expect(c.match(take(strokes(4, 600), { ms: 600, seed: 3 }).frames, "Right")).toBeNull();
  });

  it("tightens a movement that looks like drumming", () => {
    const k = new MotionClassifier();
    const chop: Path = (u) => ({ dx: 0, dy: -1.5 * Math.sin(Math.PI * u), open: 0.1 });
    k.setSigns([drumming(), moving("chop", chop, { ms: 330 })]);
    const [m] = k.models();
    expect(m.drummingHits).toBeGreaterThan(0);
    expect(m.limit).toBeLessThan(m.ownLimit);
  });
});

/** Feed a stream of readings through tracks and the spotter; returns when each sign fired. */
function run(stream: { t: number; hand: ReturnType<typeof readings>[number]["hand"] }[], c: MotionClassifier) {
  const tracks = new HandTracks();
  const spotter = new MotionSpotter(c);
  const fired: { id: string; t: number }[] = [];
  for (const { t, hand } of stream) {
    const f = spotter.update(tracks.update([hand], t), t);
    if (f) fired.push({ id: f.sign.id, t });
  }
  return fired;
}
const seq = (...parts: [Path, MoveOptions][]) => {
  let t0 = 0;
  return parts.flatMap(([p, o]) => {
    const rs = readings(p, { ...o, t0 }).slice(t0 ? 1 : 0);
    t0 = rs[rs.length - 1].t;
    return rs;
  });
};

describe("MotionSpotter", () => {
  const c = new MotionClassifier();
  c.setSigns([drumming(), moving("swipe", SWIPE_OUT), moving("circle", CIRCLE)]);

  it("fires once, just after the movement ends", () => {
    const s = seq([STILL, { ms: 500 }], [SWIPE_OUT, { ms: 430, seed: 5 }], [(u) => ({ dx: 4 - u * 0, dy: 0 }), { ms: 800, seed: 6 }]);
    // The last part holds still where the swipe ended (x + 4 palms).
    const fired = run(s, c);
    expect(fired.map((f) => f.id)).toEqual(["swipe"]);
    expect(fired[0].t).toBeGreaterThanOrEqual(930 - 40);
    expect(fired[0].t).toBeLessThanOrEqual(930 + 150);
  });

  it("never fires during drumming", () => {
    const s = seq([strokes(4, 6000), { ms: 6000, seed: 21, noise: 0.08 }]);
    expect(run(s, c)).toEqual([]);
  });

  it("doesn't count the way back as another sign", () => {
    const back: Path = (u) => ({ dx: 4 - 4 * u, dy: 0 });
    const s = seq([STILL, { ms: 400 }], [SWIPE_OUT, { ms: 430, seed: 7 }], [back, { ms: 500, seed: 8 }], [STILL, { ms: 600, seed: 9 }]);
    expect(run(s, c).map((f) => f.id)).toEqual(["swipe"]);
  });
});

describe("a movement that ends in the shape of a held sign", () => {
  const HALF = 0.5;
  const shape = (id: string, open: number): Sign => ({ id, name: id, intent: { type: "CHORD_OFF" }, variants: [{ id: "h", samples: Array.from({ length: 12 }, (_, i) => handFeature(handAt(0.5, 0.5, { open: open + 0.03 * Math.sin(i * 5) }), "Right")) }] });
  const swiping = [drumming(), shape("palm", 1), shape("half", HALF), moving("swipe", SWIPE_OUT)];
  const opening = [drumming(), shape("palm", 1), moving("open", OPEN_UP)];
  const at = (dx: number, open = 1): Path => () => ({ dx, dy: 0, open });
  const FIST: Path = at(0, 0);

  /** Every sign that fires, held or moving, the way the app reads a hand. */
  function play(signs: Sign[], ...parts: [Path, MoveOptions][]) {
    const shapes = new SignClassifier();
    shapes.setSigns(signs);
    const moving = new MotionClassifier();
    moving.setSigns(signs);
    const spotter = new MotionSpotter(moving);
    const tracks = new HandTracks();
    const speed = new MotionMeter();
    const gate = new GestureGate({ dwellMs: 200 });
    const fired: { id: string; t: number }[] = [];
    for (const { t, hand } of seq(...parts)) {
      const [v] = speed.update([hand], t);
      const sign = v <= 3 ? shapes.classify(hand.feature).sign : null;
      const now = tracks.update([hand], t);
      const moved = spotter.update(now, t, [sign]);
      const g = gate.update(sign && !spotter.busy(now[0].id) && !spotter.isMuted(now[0].id, sign.id) ? sign.id : null, t);
      if (g.fired) spotter.noteFired(t);
      for (const id of [moved?.sign.id, g.fired]) if (id) fired.push({ id, t });
    }
    return fired;
  }
  const ids = (signs: Sign[], ...parts: [Path, MoveOptions][]) => play(signs, ...parts).map((f) => f.id);

  describe.each([15, 30, 60])("at %i pictures a second", (fps) => {
    it.each([1, 2, 3, 4, 5, 6])("fires only the movement (hand %i)", (seed) => {
      expect(ids(opening, [FIST, { ms: 500, fps, seed }], [OPEN_UP, { ms: 430, fps, seed: seed + 10 }], [at(0), { ms: 1500, fps, seed: seed + 20 }])).toEqual(["open"]);
      expect(ids(swiping, [strokes(3, 1000), { ms: 1000, fps, seed }], [SWIPE_OUT, { ms: 430, fps, seed: seed + 10 }], [at(4), { ms: 1500, fps, seed: seed + 20 }])).toEqual(["swipe"]);
    });

    it("still fires another sign made right after it, as soon as before", () => {
      const fired = play(swiping, [strokes(3, 1000), { ms: 1000, fps }], [SWIPE_OUT, { ms: 430, fps, seed: 5 }], [(u) => ({ dx: 4, dy: 0, open: 1 - (1 - HALF) * u }), { ms: 150, fps }], [at(4, HALF), { ms: 1000, fps }]);
      expect(fired.map((f) => f.id)).toEqual(["swipe", "half"]);
      expect(fired[1].t).toBeLessThan(1580 + 550);
    });

    it("still fires a sign that looks much like that shape", () => {
      const near = [drumming(), shape("palm", 1), shape("near", 0.7), moving("swipe", SWIPE_OUT)];
      for (const ms of [80, 150, 300]) expect(ids(near, [strokes(3, 1000), { ms: 1000, fps }], [SWIPE_OUT, { ms: 430, fps, seed: 5 }], [(u) => ({ dx: 4, dy: 0, open: 1 - 0.3 * u }), { ms, fps }], [at(4, 0.7), { ms: 1000, fps }])).toEqual(["swipe", "near"]);
    });

    it("fires that sign again once the hand has been away", () => {
      const away: [Path, MoveOptions] = [at(4, 0), { ms: 400, fps }];
      expect(ids(swiping, [strokes(3, 1000), { ms: 1000, fps }], [SWIPE_OUT, { ms: 430, fps, seed: 5 }], [at(4), { ms: 600, fps }], away, [at(4), { ms: 600, fps }])).toEqual(["swipe", "palm"]);
    });
  });
});

describe("checkMovement", () => {
  it("reports recognition, drumming and a start shape that is already a sign", () => {
    const fist = handFeature(handAt(0.5, 0.5, { open: 0 }), "Right");
    const held: Sign = { id: "fist", name: "Fist", intent: { type: "CHORD_OFF" }, variants: [{ id: "h", samples: [fist, fist, fist] }] };
    const open = moving("open", OPEN_UP);
    open.variants[0].takes = open.variants[0].takes!.map((t) => ({ ...t, start: fist }));
    const signs = [drumming(), held, open, moving("swipe", SWIPE_OUT)];
    const mc = new MotionClassifier();
    mc.setSigns(signs);
    const sc = new SignClassifier();
    sc.setSigns(signs);
    const r = checkMovement(open, 0, mc, sc);
    expect(r.recognized).toBe(r.takes);
    expect(r.drummingHits).toBe(0);
    expect(r.startsLike?.id).toBe("fist");
    expect(r.advice.join(" ")).toMatch(/Starts like "Fist"/);
  });
});

describe("saving movements", () => {
  it("keeps takes through a vocabulary file, on the built-in signs too", async () => {
    const { parseSigns, toFile, newVocabulary } = await import("../../vocab/vocabulary");
    const stop: Sign = { id: "stop", name: "Stop", intent: { type: "PAUSE" }, variants: [{ id: "m", samples: [], takes: takes(CIRCLE, 2) }] };
    const v = newVocabulary("t", [drumming(), stop, moving("swipe", SWIPE_OUT)]);
    const { signs } = parseSigns(JSON.parse(JSON.stringify(toFile(v))));
    expect(signs.map((s) => s.id)).toEqual([REST_ID, "stop", "swipe"]);
    expect(signs.map((s) => s.variants[0].takes?.length)).toEqual([2, 2, 6]);
    const c = new MotionClassifier();
    c.setSigns(signs);
    expect(c.models().map((m) => m.sign.id)).toEqual(["stop", "swipe"]);
  });
});
