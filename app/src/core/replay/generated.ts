// A made-up recording: a computer-drawn hand follows the prompts of a real test. It shows that
// the tool works, not that recognition works on a real hand.
import { frameHands } from "../signs/features";
import { handAt, rng, strokes, type Path } from "../signs/motion/testing";
import { restSign, type Sign } from "../signs/types";
import type { HandsFile, ReadingSettings } from "./handsFile";
import { HandsTestSession, type TestPlan } from "./session";

export interface Generated extends Omit<TestPlan, "names"> {
  /** How each sign is made, by name. A path that stays put is a held shape. */
  moves: Record<string, Path>;
  signs?: Sign[];
  settings?: Partial<ReadingSettings>;
  fps?: number;
  /** Wobble, in palm lengths. */
  noise?: number;
  /** Share of pictures in which the camera loses the hand. */
  lost?: number;
  /** Something the player does while just playing, once every four seconds. */
  habit?: Path;
  seed?: number;
}

const DRUM: Path = strokes(3, 1000);
/** From the prompt to the move, and how long the move takes. */
const REACTION_MS = 700;
const MOVE_MS = 450;
const HOLD_MS = 1300;
/** The hand gets into place this long before moving, as a share of the move. */
const APPROACH = 0.5;
const ASPECT = 640 / 480;

export function generateHands({ moves, times, playingSeconds, signs = [restSign()], settings, fps = 30, noise = 0.03, lost = 0, habit, seed = 1 }: Generated): HandsFile {
  const session = new HandsTestSession(
    { names: Object.keys(moves), untaught: Object.keys(moves).filter((n) => !signs.some((s) => s.name === n)), times, playingSeconds },
    { signs, settings: { dwell: 200, strict: 1, motion: 3, bothHands: false, ...settings }, camera: { width: 640, height: 480 }, recordedAt: "2026-01-01T00:00:00.000Z" },
    0,
  );
  const r = rng(seed);
  let shown = "";
  let since = 0;
  let speed = 1;
  let plain: Path | null = null;
  for (let k = 0; !session.done; k++) {
    const t = (k * 1000) / fps;
    // Drum, unless the prompt calls for something.
    let state = DRUM((t % 1000) / 1000);
    const name = shown.startsWith("NOW: ") ? shown.slice(5) : "";
    const path = name ? moves[name] : habit && shown === "Just play" && t % 4000 > 2000 ? habit : null;
    const u = name ? (t - since - REACTION_MS) / (MOVE_MS * speed) : ((t % 4000) - 2000) / MOVE_MS;
    if (plain) state = plain(name ? Math.min(1, Math.max(0, u)) : 0);
    else if (path && u >= -APPROACH && u * MOVE_MS < HOLD_MS) state = path(Math.min(1, Math.max(0, u)));
    const w = () => r() * noise;
    const drawn = handAt(0.4 + (state.dx + w()) * 0.08, 0.55 - (state.dy + w()) * 0.08, { open: (state.open ?? 1) + w() / 2, roll: (state.roll ?? 0) + w() * 20, size: 0.08 * (state.size ?? 1) });
    const lm = drawn.map((p) => ({ ...p, x: p.x / ASPECT })); // drawn on a square, seen by a wide camera
    const hands = (r() + 1) / 2 < lost ? [] : frameHands([{ lm, handedness: "Right" }], ASPECT);
    const { title, sub } = session.tick(t, hands);
    if (title === shown) continue;
    shown = title;
    const called = /^(?:NOW: |Next: ")([^"]+)/.exec(title)?.[1];
    if (!/hold still|learn it/i.test(sub) && title !== "Get ready to do it again") plain = null;
    else if (called) plain = moves[called];
    since = t;
    speed = 1 + r() * 0.15;
  }
  return session.result()!.hands;
}
