import { describe, expect, it } from "vitest";
import type { Intent } from "../../intents/intents";
import { SignClassifier } from "../classifier";
import { handFeature, type Hand } from "../features";
import type { Change } from "../modifiers";
import { REST_ID, type Modifier, type Sign } from "../types";
import { MotionClassifier } from "./classifier";
import { checkModifier } from "./modifierChecks";
import { ModifierClassifier } from "./modifierClassifier";
import { ModifierRecordingSession, modifierSteps } from "./recording";
import { MotionSpotter, type MotionFired } from "./spotter";
import { CIRCLE, handAt, readings, rng, STILL, strokes, SWIPE_OUT, take, type MoveOptions, type Path } from "./testing";
import { HandTracks } from "./tracks";

/** Hand shapes, told apart by how open the hand is. */
const ONE = 1;
const TWO = 0.5;
const with_ = (open: number, p: Path): Path => (u) => ({ ...p(u), open });
const TURN: Path = (u) => ({ dx: 0, dy: 0, roll: 90 * u });
const TURNED: Path = () => ({ dx: 0, dy: 0, roll: 90 });
const LIFT: Path = (u) => ({ dx: 0, dy: 3 * u });
const DROP: Path = (u) => ({ dx: 0.5 * u, dy: -5 * u });

const samples = (open: number) => {
  const r = rng(3);
  return Array.from({ length: 12 }, () => handFeature(handAt(0.5, 0.5, { open: open + 0.03 * r() }), "Right"));
};
const held = (id: string, open: number, degree: number, modifiers: Modifier[] = []): Sign => ({ id, name: id, intent: { type: "SET_CHORD", degree }, variants: [{ id: "v", samples: samples(open) }], modifiers });
const start = samples(ONE)[0];
const takes = (p: Path, end = start, n = 6) => Array.from({ length: n }, (_, i) => ({ ...take(with_(ONE, p), { ms: 400 + 30 * (i % 3), seed: i + 1, warp: 0.85 + 0.1 * (i % 3) }), start, end }));
const modifier = (id: string, change: Change, p: Path, o: Partial<Modifier> = {}): Modifier => ({ id, change, takes: takes(p), leaving: [take(with_(ONE, DROP), { ms: 350, seed: 50 }), take(with_(ONE, DROP), { ms: 450, seed: 51 })], shared: true, ...o });
const MINOR: Change = { type: "CHORD", to: "minor" };
const SEVENTH: Change = { type: "CHORD", to: "seventh" };

const congas: Intent = { type: "RHYTHM_TOGGLE", pattern: "congas" };
const swipe: Sign = { id: "swipe", name: "swipe", intent: congas, variants: [{ id: "m", samples: [], takes: takes(SWIPE_OUT) }], modifiers: [modifier("only", { type: "ONLY" }, TURN)] };
const SIGNS = [held("I", ONE, 0, [modifier("minor", MINOR, TURN), modifier("7", SEVENTH, LIFT)]), held("IV", TWO, 3), swipe];

type Reading = { t: number; hand: Hand };
const seq = (...parts: [Path, MoveOptions][]): Reading[] => {
  let t0 = 0;
  return parts.flatMap(([p, o], i) => {
    const rs = readings(p, { seed: 60 + i, ...o, t0 }).slice(t0 ? 1 : 0);
    t0 = rs[rs.length - 1].t;
    return rs;
  });
};

/** What fires, and which held signs could still be read, for a stream of one hand. */
function run(stream: Reading[], signs = SIGNS) {
  const shapes = new SignClassifier();
  const moving = new MotionClassifier();
  const modifiers = new ModifierClassifier();
  for (const c of [shapes, moving, modifiers]) c.setSigns(signs);
  const spotter = new MotionSpotter(moving, modifiers);
  const tracks = new HandTracks();
  const fired: (MotionFired & { t: number })[] = [];
  const readable: { t: number; id: string }[] = [];
  for (const { t, hand } of stream) {
    const now = tracks.update([hand], t);
    const sign = shapes.classify(hand.feature).sign;
    const f = spotter.update(now, t, [sign]);
    if (f) fired.push({ ...f, t });
    if (sign && !spotter.busy(now[0].id) && !spotter.isMuted(now[0].id, sign.id)) readable.push({ t, id: sign.id });
  }
  return { fired, readable, names: fired.map((f) => (f.kind === "modifier" ? `${f.sign.id}+${f.modifier.id}` : f.sign.id)) };
}

describe("a modifier after a held sign", () => {
  it("fires just after the move, and knows its sign", () => {
    const r = run(seq([with_(ONE, STILL), { ms: 600 }], [with_(ONE, TURN), { ms: 430 }], [with_(ONE, TURNED), { ms: 800 }]));
    expect(r.names).toEqual(["I+minor"]);
    expect(r.fired[0].t).toBeLessThan(1030 + 180);
    expect(r.fired[0]).toMatchObject({ since: 0 });
  });
  it("tells two modifiers apart", () => {
    const up: Path = () => ({ dx: 0, dy: 3 });
    expect(run(seq([with_(ONE, STILL), { ms: 600 }], [with_(ONE, LIFT), { ms: 430 }], [with_(ONE, up), { ms: 600 }])).names).toEqual(["I+7"]);
  });
  it("taught on one chord, works on another shape", () => {
    expect(run(seq([with_(TWO, STILL), { ms: 600 }], [with_(TWO, TURN), { ms: 430 }], [with_(TWO, TURNED), { ms: 600 }])).names).toEqual(["IV+minor"]);
  });
  it("works when the hand moves off before the sign itself has fired", () => {
    expect(run(seq([with_(ONE, STILL), { ms: 150 }], [with_(ONE, TURN), { ms: 430 }], [with_(ONE, TURNED), { ms: 600 }])).names).toEqual(["I+minor"]);
  });
  it("keeps its own shape from firing again until the hand goes away, but not another sign", () => {
    const gone: Path = () => ({ dx: 0, dy: 0, open: 0 });
    const r = run(seq([with_(ONE, STILL), { ms: 600 }], [with_(ONE, TURN), { ms: 430 }], [with_(ONE, TURNED), { ms: 1000 }], [with_(TWO, TURNED), { ms: 300 }], [gone, { ms: 500 }], [with_(ONE, STILL), { ms: 400 }]));
    const after = r.readable.filter((x) => x.t > 1030);
    expect(after.some((x) => x.id === "I" && x.t < 2030)).toBe(false);
    expect(after.some((x) => x.id === "IV" && x.t < 2400)).toBe(true);
    expect(after.some((x) => x.id === "I" && x.t > 2830)).toBe(true);
  });
  it("silences the sign it ends on", () => {
    const toTwo: Path = (u) => ({ dx: 0, dy: 0, roll: 90 * u, open: ONE + (TWO - ONE) * u });
    const signs = [held("I", ONE, 0, [modifier("aug", { type: "CHORD", to: "augmented" }, toTwo)]), held("IV", TWO, 3)];
    signs[0].modifiers![0].takes = Array.from({ length: 6 }, (_, i) => ({ ...take(toTwo, { ms: 400 + 30 * (i % 3), seed: i + 1 }), start, end: samples(TWO)[0] }));
    const r = run(seq([with_(ONE, STILL), { ms: 600 }], [toTwo, { ms: 430 }], [with_(TWO, TURNED), { ms: 900 }]), signs);
    expect(r.names).toEqual(["I+aug"]);
    expect(r.readable.some((x) => x.id === "IV" && x.t > 1100)).toBe(false);
    const shapes = new SignClassifier();
    const mods = new ModifierClassifier();
    shapes.setSigns(signs);
    mods.setSigns(signs);
    expect(checkModifier(signs[0], "aug", mods, shapes).advice.join(" ")).toMatch(/Ends like "IV"/);
  });
});

describe("what must not set a modifier off", () => {
  it("dropping the hand, changing chord, or steering a knob slowly", () => {
    const low: Path = () => ({ dx: 0.5, dy: -5 });
    expect(run(seq([with_(ONE, STILL), { ms: 600 }], [with_(ONE, DROP), { ms: 400 }], [with_(ONE, low), { ms: 500 }])).names).toEqual([]);
    expect(run(seq([with_(ONE, STILL), { ms: 600 }], [(u) => ({ dx: 0, dy: 0, open: ONE + (TWO - ONE) * u }), { ms: 200 }], [with_(TWO, STILL), { ms: 600 }])).names).toEqual([]);
    expect(run(seq([with_(ONE, STILL), { ms: 600 }], [with_(ONE, (u) => ({ dx: 0, dy: 0, roll: 40 * u })), { ms: 2500 }], [with_(ONE, () => ({ dx: 0, dy: 0, roll: 40 })), { ms: 500 }])).names).toEqual([]);
  });
  it("the same move without a sign before it, or drumming", () => {
    const fist = 0;
    expect(run(seq([with_(fist, STILL), { ms: 600 }], [with_(fist, TURN), { ms: 430 }], [with_(fist, TURNED), { ms: 600 }])).names).toEqual([]);
    expect(run(seq([strokes(4, 6000), { ms: 6000, noise: 0.08 }])).names).toEqual([]);
  });
});

describe("a modifier after a sign that moves", () => {
  const out: Path = () => ({ dx: 4, dy: 0 });
  const outTurn: Path = (u) => ({ dx: 4, dy: 0, roll: 90 * u });
  const outTurned: Path = () => ({ dx: 4, dy: 0, roll: 90 });
  const signs = [{ ...swipe }, { id: REST_ID, name: "Just playing", intent: { type: "NONE" } as Intent, variants: [{ id: "v1", samples: [] }] }];
  it("follows a short pause", () => {
    expect(run(seq([STILL, { ms: 400 }], [SWIPE_OUT, { ms: 430 }], [out, { ms: 500 }], [outTurn, { ms: 430 }], [outTurned, { ms: 500 }]), signs).names).toEqual(["swipe", "swipe+only"]);
  });
  it("not a long one", () => {
    expect(run(seq([STILL, { ms: 400 }], [SWIPE_OUT, { ms: 430 }], [out, { ms: 2600 }], [outTurn, { ms: 430 }], [outTurned, { ms: 500 }]), signs).names).toEqual(["swipe"]);
  });
});

describe("teaching a modifier", () => {
  const check = (m: Modifier) => {
    const signs = [held("I", ONE, 0, [m, modifier("7", SEVENTH, LIFT)]), held("IV", TWO, 3)];
    const shapes = new SignClassifier();
    const mods = new ModifierClassifier();
    shapes.setSigns(signs);
    mods.setSigns(signs);
    return checkModifier(signs[0], m.id, mods, shapes);
  };
  it("says when it's fine", () => expect(check(modifier("minor", MINOR, TURN))).toEqual({ ok: true, advice: ['Recognized 6 of 6. Leaving "I" doesn\'t set it off.'] }));
  it("warns about a move like leaving the sign, like another modifier, or never checked", () => {
    expect(check(modifier("minor", MINOR, DROP)).advice.join(" ")).toMatch(/Leaving "I" would have set this off/);
    expect(check(modifier("minor", MINOR, LIFT)).advice.join(" ")).toMatch(/Looks like "seventh"/);
    expect(check(modifier("minor", MINOR, CIRCLE, { leaving: [] })).advice.join(" ")).toMatch(/last step too/);
  });

  it("records the move and the ways of leaving, added to what was there", () => {
    const sign = held("I", ONE, 0);
    const m: Modifier = { id: "m", change: MINOR, takes: takes(TURN, start, 2), leaving: [], shared: true };
    const steps = modifierSteps("I", false, "drums", { plain: 2, inHandTakes: 0, leave: 1 });
    const rec = new ModifierRecordingSession(sign, m, steps, 0);
    let now = 0;
    for (const p of [TURN, TURN, DROP]) {
      while (!rec.capturing) rec.tick((now += 33), []);
      const t0 = now;
      const rs = [...readings(with_(ONE, STILL), { ms: 500, t0 }), ...readings(with_(ONE, p), { ms: 430, t0: t0 + 500 }), ...readings(with_(ONE, () => p(1)), { ms: 600, t0: t0 + 930 })];
      for (const r of rs) if (r.t > now) rec.tick((now = r.t), [r.hand]);
      while (rec.capturing && !rec.done) rec.tick((now += 33), []);
    }
    expect(rec.done).toBe(true);
    const got = rec.result()!.modifier;
    expect([got.takes.length, got.leaving.length]).toEqual([4, 1]);
  });
});
