// One light for the performer: green is fine, amber is worth a look after the song, red needs
// someone at the laptop now. With it come a few words on what is wrong, never numbers.
import type { Stats } from "./monitor";
import type { Problem } from "./problems";

export type Level = "off" | "green" | "amber" | "red";

export interface Health {
  level: Level;
  /** A few words for the video, empty when all is well. */
  why: string;
}

/** What the health light sees and nothing else on screen says. Only a stuck note or no sound is worth a look mid-song. */
export function healthProblem({ why }: Health): Problem | null {
  const fix = UNSAID[why];
  return fix ? { id: "health", level: why === STUCK || why === NO_SOUND ? "serious" : "later", text: why, fix } : null;
}

/** What is known rather than measured. */
export interface Facts {
  running: boolean;
  cameraOk: boolean;
  trackingOk: boolean;
  /** The window is hidden or covered: the browser stops the camera pictures. */
  hidden: boolean;
  /** The sound should go to the DAW, and its port is there. */
  dawWanted: boolean;
  dawConnected: boolean;
  /** The browser's sound is on, or off on purpose. */
  soundOk: boolean;
  /** Notes that should have ended and didn't. */
  stuckNotes: number;
  /** Unevenness of the DAW's clock (ms), while following it. */
  clockJitterMs: number | null;
}

/** Slower than this, a sign takes noticeably longer to be seen. */
const SLOW_CAMERA_FPS = 12;
const SLOW_TRACKING_FPS = 8;
const UNEVEN_CLOCK_MS = 8;
/** A few late notes are a hiccup; this many in ten seconds is a stutter. */
const MANY_STALLS = 3;
const MANY_LATE = 5;

const STUCK = "Stuck note: press Esc";
const NO_SOUND = "Sound is off";
const BUSY = "Close other programs and browser tabs.";
/** What to do about each thing that has no message of its own. The camera, Logic and a covered window do. */
const UNSAID: Record<string, string | undefined> = {
  [STUCK]: "It stops every note.",
  [NO_SOUND]: "Reload this page and press Start.",
  "Music is stuttering": BUSY,
  "Computer is busy": BUSY,
  "Hand tracking is slow": BUSY,
  "Camera is slow": "More light helps: in the dark, a camera takes fewer pictures.",
  "Logic's tempo is uneven": "Logic's computer may be busy.",
};

export function judge(f: Facts, s: Stats): Health {
  if (!f.running) return { level: "off", why: "" };
  const red = (why: string): Health => ({ level: "red", why });
  const amber = (why: string): Health => ({ level: "amber", why });
  if (f.stuckNotes) return red(STUCK);
  if (!f.cameraOk) return red("Camera lost");
  if (!f.trackingOk) return red("Hand tracking stopped");
  if (f.dawWanted && !f.dawConnected) return red("Logic not connected");
  if (!f.soundOk) return red(NO_SOUND);
  if (s.stalls >= MANY_STALLS || s.lateNotes >= MANY_LATE) return red("Music is stuttering");
  if (f.hidden) return amber("Window covered: signs paused");
  if (s.cameraFps !== null && s.cameraFps < SLOW_CAMERA_FPS) return amber("Camera is slow");
  if (s.trackedFps !== null && s.trackedFps < SLOW_TRACKING_FPS) return amber("Hand tracking is slow");
  if (s.stalls || s.lateNotes) return amber("Computer is busy");
  if (f.clockJitterMs !== null && f.clockJitterMs > UNEVEN_CLOCK_MS) return amber("Logic's tempo is uneven");
  return { level: "green", why: "" };
}

const RANK: Record<Level, number> = { off: 0, green: 0, amber: 1, red: 2 };
/** Checks in a row (one a second) before the light gets worse, and before it gets better. */
const WORSE_AFTER = 2;
const BETTER_AFTER = 4;

/** Keeps the light from flickering: one bad second doesn't change it, and it clears slowly. */
export class HealthLight {
  shown: Health = { level: "off", why: "" };
  private streak = 0;
  private direction = 0;

  update(next: Health): Health {
    if (next.level === "off" || this.shown.level === "off") {
      this.shown = next;
      this.streak = 0;
      return next;
    }
    const direction = Math.sign(RANK[next.level] - RANK[this.shown.level]);
    this.streak = direction && direction === this.direction ? this.streak + 1 : 1;
    this.direction = direction;
    if (!direction) this.shown = next; // the same colour: keep the words fresh
    else if (this.streak >= (direction > 0 ? WORSE_AFTER : BETTER_AFTER)) {
      this.shown = next;
      this.streak = 0;
    }
    return this.shown;
  }
}
