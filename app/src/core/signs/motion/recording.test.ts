import { describe, expect, it } from "vitest";
import type { Hand } from "../features";
import { RecordingSession } from "../recording";
import { REST_ID, restSign, type Sign } from "../types";
import { movementSteps, MovementRecordingSession } from "./recording";
import { readings, STILL, strokes, SWIPE_OUT, type MoveOptions, type Path } from "./testing";

const sign: Sign = { id: "s", name: "Swipe", intent: { type: "CHORD_OFF" }, variants: [{ id: "m", samples: [], takes: [] }] };

/** Run a recorder with `act(step, t0)` giving the hand readings for each capture. */
function record(steps: ReturnType<typeof movementSteps>, act: (kind: string, i: number, t0: number) => { t: number; hand: Hand }[]) {
  const rec = new MovementRecordingSession(sign, sign.variants[0], steps, 0);
  let now = 0;
  for (let i = 0; i < steps.length && !rec.done; i++) {
    // Wait out "get ready" with no hands.
    while (!rec.capturing) rec.tick((now += 33), []);
    const start = now;
    for (const r of act(steps[i].kind, i, start)) if (r.t > start && !rec.done) rec.tick((now = r.t), [r.hand]);
    while (rec.capturing && !rec.done) rec.tick((now += 33), []);
  }
  return rec;
}

const part = (path: Path, o: MoveOptions) => readings(path, o).slice(1);
const swipeTake = (seed: number, t0: number) => [...part(STILL, { ms: 600, t0, seed }), ...part(SWIPE_OUT, { ms: 420, t0: t0 + 600, seed }), ...part((u) => ({ dx: 4 + 0 * u, dy: 0 }), { ms: 1000, t0: t0 + 1020, seed })];

describe("MovementRecordingSession", () => {
  it("keeps the moving part of each take, and picks it out of drumming", () => {
    const steps = movementSteps("Swipe", "drums", { plain: 4, inHandTakes: 0, groove: 2 });
    const rec = record(steps, (kind, i, t0) => {
      if (kind === "plain") return swipeTake(i + 1, t0);
      // Drum, swipe, drum.
      return [...part(strokes(4, 900), { ms: 900, t0, seed: 30 + i, noise: 0.06 }), ...part(SWIPE_OUT, { ms: 420, t0: t0 + 900, seed: 40 + i }), ...part(strokes(4, 1500), { ms: 1500, t0: t0 + 1320, seed: 50 + i, noise: 0.06, x: 0.5 + 4 * 0.08 })];
    });
    expect(rec.done).toBe(true);
    const r = rec.result()!;
    expect(r.variant.takes!.length).toBe(6);
    const ms = r.variant.takes!.map((t) => t.frames[t.frames.length - 1].t - t.frames[0].t);
    for (const d of ms.slice(0, 4)) {
      expect(d).toBeGreaterThan(350);
      expect(d).toBeLessThan(600);
    }
    expect(r.variant.takes![0].start).toHaveLength(63);
  });

  it("doesn't keep a take with no movement", () => {
    const rec = record(movementSteps("Swipe", "drums", { plain: 2, inHandTakes: 0, groove: 0 }), (_, i, t0) => part(STILL, { ms: 2400, t0, seed: i }));
    expect(rec.result()).toBeNull();
  });
});

describe("RecordingSession for just playing", () => {
  it("also keeps how each hand moved", () => {
    const rest = restSign();
    const rec = new RecordingSession(rest, rest.variants[0], [{ title: "Play", sub: "", ms: 3000, ready: 100 }], 0);
    let now = 0;
    while (!rec.capturing) rec.tick((now += 33), []);
    for (const r of part(strokes(4, 2800), { ms: 2800, t0: now, seed: 3 })) rec.tick((now = r.t), [r.hand]);
    while (!rec.done) rec.tick((now += 33), []);
    const v = rec.result()!.variant;
    expect(rec.sign.id).toBe(REST_ID);
    expect(v.samples.length).toBeGreaterThan(10);
    expect(v.takes).toHaveLength(1);
    expect(v.takes![0].frames.length).toBeGreaterThan(60);
  });
});
