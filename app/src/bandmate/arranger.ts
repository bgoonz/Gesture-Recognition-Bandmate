// Changes that take several bars: drop out and come back in, build up, fade out.
import { barCount as bars, KNOBS, PATTERN_IDS, type PatternId } from "../core/intents/intents";
import type { HeldChord } from "../core/midi/engine";
import type { LoopLayer } from "../core/looper/phrase";
import type { Progression } from "../core/music/progression";
import type { Part } from "../core/rhythm/part";
import { METER_BEATS } from "../core/music/meter";
import { BarTimer } from "../core/scheduler/barLines";
import type { Bandmate } from "./Bandmate";

interface Playing {
  chord: HeldChord | null;
  progression: Progression | null;
  drone: boolean;
  rhythms: PatternId[];
  parts: Part[];
  loop: readonly LoopLayer[];
}

export class Arranger {
  /** What is waiting for a bar line, for the "next" display. */
  pending = "";
  private saved: Playing | null = null;
  private ramp: { knob: number; from: number; to: number; start: number; ms: number; done?: () => void; undo?: number } | null = null;
  private readonly timer: BarTimer;

  constructor(private readonly app: Bandmate) {
    this.timer = new BarTimer({ clock: app.clock, bars: app.bars });
  }

  private playing(): Playing | null {
    const { app } = this;
    const p = { chord: app.engine.chord, progression: app.progression.current, drone: app.droneOn, rhythms: app.player.list(), parts: app.player.parts(), loop: app.loops.layers };
    return p.loop.length || p.chord !== null || p.progression || p.drone || p.rhythms.length || p.parts.length ? p : null;
  }

  private atBar(n: number, what: string, fn: (at: number) => void) {
    this.pending = what;
    this.timer.after(n, (at) => {
      this.pending = "";
      fn(at);
      this.app.renderNow();
    });
    this.app.renderNow();
  }

  /** Everything stops on the next bar, and comes back by itself after `length` bars if given. */
  dropOut(length?: number): string {
    if (!this.playing()) return "nothing is playing";
    this.atBar(1, "drop out", (at) => {
      this.silence(at);
      if (length) this.atBar(length, `back in after ${bars(length)}`, (t) => this.restore(t));
    });
    return `dropping out at the next bar${length ? `, back in after ${bars(length)}` : ""}`;
  }

  comeBack(): string {
    if (!this.saved) return "nothing to bring back";
    this.timer.clear();
    this.atBar(1, "back in", (at) => this.restore(at));
    return "back in at the next bar";
  }

  private silence(at: number) {
    const { app } = this;
    this.saved = this.playing() ?? this.saved;
    app.progression.release();
    app.loops.player.stop(at);
    app.engine.playChordAt(null, at);
    if (app.droneOn) app.engine.droneOff(at);
    app.droneOn = false;
    app.player.stopAllAtBar();
  }

  private restore(at: number) {
    const { app, saved } = this;
    if (!saved) return;
    this.saved = null;
    if (saved.progression) app.progression.start(saved.progression);
    else if (saved.chord) app.engine.playChordAt(saved.chord, at);
    if (saved.drone && !app.droneOn) {
      app.engine.droneOn(at);
      app.droneOn = true;
    }
    if (saved.loop.length) app.loops.play(saved.loop);
    saved.parts.forEach((p) => app.player.startPart(p));
    PATTERN_IDS.filter((id) => saved.rhythms.includes(id)).forEach((id) => app.player.start(id));
  }

  /** Move a knob smoothly over a number of bars. */
  rampKnob(knob: number, to: number, length: number): string {
    this.startRamp(knob, to, length);
    return `${KNOBS[knob]} to ${Math.round((to / 127) * 100)}% over ${bars(length)}`;
  }

  /** Turn Intensity down over `length` bars, stop at the bar, and put the knob back. */
  fadeOut(length: number): string {
    if (!this.playing()) return "nothing is playing";
    const { app } = this;
    const before = app.macroVals[0];
    this.startRamp(0, 0, length, () => this.atBar(1, "silence", (at) => {
      this.silence(at);
      app.scheduler.after(1500, () => app.setMacro(0, before));
    }));
    this.ramp!.undo = before;
    return `fading out over ${bars(length)}`;
  }

  private startRamp(knob: number, to: number, length: number, done?: () => void) {
    const beats = length * METER_BEATS[this.app.player.currentMeter];
    this.ramp = { knob, from: this.app.macroVals[knob], to, start: performance.now(), ms: (beats * 60000) / this.app.clock.bpm, done };
  }

  /** Take back a drop out or fade: call it off, or bring back what it silenced. */
  undoSilence(): string {
    if (this.saved) return this.comeBack();
    const planned = !!this.pending || !!this.ramp;
    this.clear();
    return planned ? "called off" : "";
  }

  /** Leave a knob where a ramp has brought it. */
  stopRamp() {
    this.ramp = null;
  }

  /** Panic: forget everything planned. */
  clear() {
    this.timer.clear();
    this.pending = "";
    this.saved = null;
    if (this.ramp?.undo !== undefined) this.app.setMacro(this.ramp.knob, this.ramp.undo);
    this.ramp = null;
  }

  tick() {
    this.timer.tick();
    const r = this.ramp;
    if (!r) return;
    const x = Math.min(1, (performance.now() - r.start) / r.ms);
    const v = Math.round(r.from + (r.to - r.from) * x);
    if (v !== this.app.macroVals[r.knob]) this.app.setMacro(r.knob, v);
    if (x < 1) return;
    this.ramp = null;
    r.done?.();
  }
}
