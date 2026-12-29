// Collects how well the app keeps up: camera, hand tracking, the music's timing, a busy page.
// Pure: it is told what happened and when (performance.now() ms).
import { NOTE_ON } from "../midi/contract";
import { LOOKAHEAD_MS } from "../scheduler/scheduler";
import { Recent } from "./recent";

/** Rates and percentiles look back this far. */
const WINDOW_MS = 10_000;
const MINUTE_MS = 60_000;
/** Rates mean nothing until the camera has been watched this long. */
const ENOUGH_MS = 3000;
/** A timed note counts as late when it is sent this long after it should sound. */
const LATE_MS = 5;

export interface Stats {
  /** Camera pictures per second, and how many of them were looked at for hands; null until known. */
  cameraFps: number | null;
  trackedFps: number | null;
  /** Pictures passed over because hand tracking was still busy, per second. */
  skippedFps: number | null;
  /** How long hand tracking takes: typical, and the slowest one in twenty. */
  trackingMs: { p50: number | null; p95: number | null };
  /** Timed notes sent in the last 10 s, how many of them late, and the latest. */
  notes: number;
  lateNotes: number;
  latestMs: number;
  /** Times in the last 10 s that the music was held up for longer than it is sent ahead, so notes were missed. */
  stalls: number;
  longestTickMs: number;
  /** Times in the last minute that the page was busy for long, and the longest. */
  longFrames: number;
  longestFrameMs: number;
}

export class PerformanceMonitor {
  private readonly pictures = new Recent(WINDOW_MS);
  private readonly skips = new Recent(WINDOW_MS);
  private readonly tracking = new Recent(WINDOW_MS);
  private readonly lateness = new Recent(WINDOW_MS);
  private readonly ticks = new Recent(WINDOW_MS);
  private readonly long = new Recent(MINUTE_MS);
  private watchingSince = Infinity;
  private lastTick: number | null = null;

  /** The camera starts, or the window is back in view: what came before says nothing about now. */
  watchFrom(now: number) {
    this.watchingSince = now;
    [this.pictures, this.skips, this.tracking].forEach((r) => r.clear());
  }

  picture(now: number) {
    this.pictures.add(1, now);
  }
  skipped(now: number) {
    this.skips.add(1, now);
  }
  tracked(ms: number, now: number) {
    this.tracking.add(ms, now);
  }

  /** A MIDI message went out; `at`: when it should sound, for a timed one. */
  sent(bytes: number[], at: number | undefined, now: number) {
    if (at !== undefined && (bytes[0] & 0xf0) === NOTE_ON && bytes[2] > 0) this.lateness.add(now - at, now);
  }

  /** The scheduler ran. */
  tick(now: number) {
    if (this.lastTick !== null) this.ticks.add(now - this.lastTick, now);
    this.lastTick = now;
  }

  longFrame(ms: number, now: number) {
    this.long.add(ms, now);
  }

  stats(now: number): Stats {
    const watched = Math.min(WINDOW_MS, now - this.watchingSince);
    const rate = (r: Recent) => (watched < ENOUGH_MS ? null : (r.count(now) * 1000) / watched);
    const late = this.lateness.values(now);
    const ticks = this.ticks.values(now);
    return {
      cameraFps: rate(this.pictures),
      trackedFps: rate(this.tracking),
      skippedFps: rate(this.skips),
      trackingMs: { p50: this.tracking.percentile(0.5, now), p95: this.tracking.percentile(0.95, now) },
      notes: late.length,
      lateNotes: late.filter((x) => x > LATE_MS).length,
      latestMs: Math.max(0, ...late),
      stalls: ticks.filter((x) => x > LOOKAHEAD_MS).length,
      longestTickMs: Math.max(0, ...ticks),
      longFrames: this.long.count(now),
      longestFrameMs: this.long.max(now),
    };
  }
}
