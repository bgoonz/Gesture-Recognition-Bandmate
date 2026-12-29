import { describe, expect, it } from "vitest";
import type { Hand } from "./features";
import { HandsFree } from "./handsFree";
import { readings, STILL, strokes, SWIPE_OUT, type Path } from "./motion/testing";
import { firstSignPhases, phasesFor, RecordingSession, type RecordingView } from "./recording";
import { RecordingCues, type Cue } from "./recordingCues";
import { SignRecordingSession } from "./signRecording";
import { isMovement, restSign, type Sign, type Variant } from "./types";

const sign: Sign = { id: "s", name: "Mine", intent: { type: "SET_CHORD", degree: 0 }, variants: [{ id: "v", samples: [] }] };

/** A recording fed 30 frames a second, with the clock and what it said kept. */
function run(rec: HandsFree) {
  let now = 0;
  let view: RecordingView;
  const cues = new RecordingCues();
  const heard: Cue[] = [];
  const tick = (hands: Hand[]) => {
    now += 33;
    if (rec.done) return;
    view = rec.tick(now, hands);
    heard.push(...cues.next(view));
  };
  return {
    rec,
    heard,
    view: () => view,
    away: (ms: number) => { for (let t = 0; t < ms; t += 33) tick([]); },
    hand: (ms: number, path: Path = STILL) => readings(path, { ms, seed: 3 }).forEach((r) => tick([r.hand])),
  };
}
const quick = () => run(new HandsFree(new RecordingSession(sign, sign.variants[0], firstSignPhases(), 0), 0));
const variantOf = (rec: HandsFree) => (rec.result() as { variant: Variant }).variant;

describe("recording without touching the computer", () => {
  it("waits for a hand, however long that takes, then for it to be still", () => {
    const r = quick();
    r.away(20_000);
    expect(r.view()).toMatchObject({ waiting: "hand", capturing: false, countdown: 0 });
    r.hand(1500, (u) => ({ dx: 12 * u, dy: 0 }));
    expect(r.view().waiting).toBe("still");
    r.hand(1000);
    expect(r.view()).toMatchObject({ waiting: null, countdown: 3 });
    r.hand(6500);
    expect(r.rec.done).toBe(true);
    expect(variantOf(r.rec).samples.length).toBeGreaterThan(25);
  });

  it("pauses while the hand is gone, and loses none of the time", () => {
    const r = quick();
    r.hand(4600);
    expect(r.view().capturing).toBe(true);
    const { progress } = r.view();
    r.away(10_000);
    expect(r.view()).toMatchObject({ waiting: "paused", capturing: false });
    expect(r.view().progress).toBeLessThan(progress + 0.2);
    expect(r.rec.done).toBe(false);
    r.hand(3500);
    expect(r.rec.done).toBe(true);
    expect(variantOf(r.rec).samples.length).toBeGreaterThan(25);
  });

  it("doesn't mind a hand that drops out for a moment", () => {
    const r = quick();
    r.hand(4600);
    r.away(300);
    expect(r.view()).toMatchObject({ waiting: null, capturing: true });
  });

  it("a move is never paused halfway", () => {
    const r = run(new HandsFree(new SignRecordingSession(sign, sign.variants[0], phasesFor(sign, "none"), "none", 0), 0));
    for (let i = 0; i < 30 && !r.rec.done; i++) {
      while (!r.rec.capturing && !r.rec.done) r.hand(33);
      r.hand(500);
      r.hand(420, SWIPE_OUT);
      while (r.rec.capturing && !r.rec.done) r.away(33); // out of view after the move
    }
    expect(isMovement(variantOf(r.rec))).toBe(true);
    expect(r.heard).not.toContainEqual({ tone: "lost" });
  });

  it("just playing: time to get there, and a jump while out of view isn't kept as a move", () => {
    const rest = restSign();
    const [phase] = phasesFor(rest, "drums");
    expect(phase.ready).toBeGreaterThanOrEqual(10_000);
    expect(phasesFor(rest, "none")[0].ready).toBe(4000);
    const r = run(new HandsFree(new RecordingSession(rest, rest.variants[0], [{ ...phase, ms: 6000 }], 0), 0));
    r.away(12_000);
    expect(r.view()).toMatchObject({ waiting: "paused", progress: 0 });
    r.hand(3000, strokes(4, 3000));
    r.away(3000);
    r.hand(3000, strokes(4, 3000));
    expect(r.rec.done).toBe(true);
    expect(variantOf(r.rec).takes).toHaveLength(2);
  });

  it("says each step once, counts in, and beeps at both ends", () => {
    const r = quick();
    r.hand(8000);
    expect(r.heard).toEqual([
      { say: "Hold up any hand shape you like" },
      { tone: "count" }, { tone: "count" }, { tone: "count" },
      { tone: "start" }, // the end is announced with what comes after it
    ]);
    const lost = quick();
    lost.hand(4600);
    lost.away(3000);
    expect(lost.heard.slice(-2)).toEqual([{ tone: "lost" }, { say: "I can't see your hand" }]);
  });
});
