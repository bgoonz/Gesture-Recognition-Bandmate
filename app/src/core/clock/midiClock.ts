import { now as perfNow, type Clock } from "./clock";
import type { InternalClock } from "./internalClock";
import { TickLine } from "./tickLine";

/** No ticks for this long while the DAW plays: its clock was lost (a closed port, a crash). */
const LOST_MS = 500;
/** A clock that comes back is followed again after a beat of steady ticks. */
const TICKS_TO_TRUST = 24;

/**
 * Follows the DAW's MIDI clock (24 ticks per quarter note, Start/Continue/Stop, Song Position).
 * Feed it raw MIDI with `handle(data, timeStamp)`; services/midi.ts wires it to a MIDIInput.
 * `ticks` is the index of the last tick received, and the first tick after Start is tick 0:
 * it marks the downbeat, so beat position `ticks / 24` is when that tick arrived.
 */
export class MidiClock implements Clock {
  readonly beatsPerBar: number;
  running = false;
  epoch = 0;
  ticks = -1;
  /** The ticks stopped and came back without a Start, so nobody knows where in the song they are. */
  adrift = false;
  onTransport: ((state: "start" | "continue" | "stop") => void) | null = null;
  private lastTickTime: number | null = null;
  private lastSeen: number | null = null;
  private readonly line = new TickLine(60000 / 120 / 24); // 120 BPM until enough ticks have arrived
  private readonly now: () => number;

  constructor({ beatsPerBar = 4, now = perfNow } = {}) {
    this.beatsPerBar = beatsPerBar;
    this.now = now;
  }

  /** Measured, to a whole number when it is that close: DAW tempos nearly always are, and jitter isn't. */
  get bpm() {
    const measured = 60000 / (this.line.tickMs * 24);
    const whole = Math.round(measured);
    return Math.abs(measured - whole) < measured * 0.002 ? whole : measured;
  }

  /** How unevenly the ticks arrive: the spread (standard deviation, ms) of the gaps between them. */
  get jitterMs() {
    return this.line.jitterMs;
  }

  /** True while the DAW's clock or transport messages are arriving (Logic sends clock only while it plays). */
  get alive() {
    return this.lastSeen !== null && this.now() - this.lastSeen < LOST_MS;
  }

  /** The ticks are arriving again after a gap, and steadily. */
  get steady() {
    return this.alive && this.line.count >= TICKS_TO_TRUST;
  }

  position(t = this.now()) {
    if (!this.running) return 0;
    if (this.lastTickTime === null) return Math.max(0, this.ticks / 24);
    return Math.max(0, (this.ticks + Math.max(0, this.line.ticksSince(t))) / 24);
  }

  timeAt(pos: number) {
    if (this.lastTickTime === null) return this.now() + (pos * 24 - this.ticks) * this.line.tickMs;
    return this.line.timeAt(pos * 24 - this.ticks);
  }

  /** After a gap: the ticks arriving now are the ones nearest to this position. */
  rejoin(position: number, t = this.now()) {
    this.ticks = Math.round(position * 24 - this.line.ticksSince(t));
    this.adrift = false;
  }

  /** Forget the DAW: its input was changed. */
  reset() {
    this.running = false;
    this.adrift = false;
    this.lastSeen = null;
    this.expectFirstTick();
    this.epoch++;
  }

  /** The DAW is about to play from `ticks` on: the ticks before say nothing about when. */
  private expectFirstTick() {
    this.lastTickTime = null;
    this.line.restart();
  }

  handle(data: ArrayLike<number>, timeStamp = this.now()) {
    const status = data[0];
    if (status === 0xf8) {
      const gap = this.lastTickTime === null ? 0 : timeStamp - this.lastTickTime;
      if (gap > 200) this.line.restart(); // a stop, or lost ticks
      if (gap >= LOST_MS && this.running) this.adrift = true;
      this.lastSeen = this.lastTickTime = timeStamp;
      this.line.add(timeStamp);
      if (this.running) this.ticks++;
      return;
    }
    this.lastSeen = timeStamp;
    if (status === 0xfa) {
      this.ticks = -1; // the next tick is the downbeat
      this.running = true;
      this.adrift = false;
      this.expectFirstTick();
      this.epoch++;
      this.onTransport?.("start");
    } else if (status === 0xfb) {
      this.running = true;
      this.expectFirstTick();
      this.onTransport?.("continue");
    } else if (status === 0xfc) {
      this.running = false;
      this.adrift = false;
      this.epoch++;
      this.onTransport?.("stop");
    } else if (status === 0xf2) {
      this.ticks = (data[1] | (data[2] << 7)) * 6 - 1; // Song Position Pointer, in 16ths; the next tick is that position
      this.adrift = false;
      this.expectFirstTick();
      this.epoch++;
    }
  }
}

/**
 * Uses the DAW's clock while its transport runs, otherwise the app's own.
 * When the DAW's clock is lost mid-song, the app's own takes over at the same beat and tempo, and
 * hands back the same way when the ticks return: the music never jumps, and `epoch` stays the same.
 */
export class ClockRouter implements Clock {
  external: MidiClock | null = null;
  /** The DAW's clock was lost and the app is keeping its beat, or it has come back. */
  onLost: ((lost: boolean) => void) | null = null;
  private last: Clock;
  private switches = 0;
  private covering = false;

  constructor(
    readonly internal: InternalClock,
    private readonly now = perfNow,
  ) {
    this.last = internal;
  }

  /** The app is keeping the beat of a DAW whose clock was lost. */
  get lost() {
    this.pick();
    return this.covering;
  }

  get active(): Clock {
    return this.pick();
  }
  private pick(): Clock {
    const { external, internal } = this;
    const playing = external?.running ? external : null;
    if (this.covering && !playing) this.covering = false; // it stopped, or isn't followed any more
    if (playing && this.last === external && !playing.alive) {
      const t = this.now();
      internal.carryOn(playing.position(t), playing.bpm, t);
      return this.handOver(internal, true);
    }
    if (playing && this.covering && playing.adrift) {
      if (!playing.steady) return internal;
      const t = this.now();
      playing.rejoin(internal.position(t), t);
    }
    if (playing && this.covering && playing.alive) return this.handOver(playing, false);
    const a = playing?.alive ? playing : internal;
    if (a !== this.last) {
      this.last = a;
      this.switches++; // counted when noticed, so epoch changes whenever the source does
    }
    return a;
  }

  private handOver(to: Clock, lost: boolean) {
    this.last = to;
    this.covering = lost;
    this.onLost?.(lost);
    return to;
  }

  get following() {
    return this.active !== this.internal;
  }
  get running() {
    return this.active.running;
  }
  get beatsPerBar() {
    return this.active.beatsPerBar;
  }
  get bpm() {
    return this.active.bpm;
  }
  get epoch() {
    this.pick();
    return this.switches + this.internal.epoch + (this.external?.epoch ?? 0);
  }
  position(t?: number) {
    return this.active.position(t);
  }
  timeAt(pos: number) {
    return this.active.timeAt(pos);
  }
}
