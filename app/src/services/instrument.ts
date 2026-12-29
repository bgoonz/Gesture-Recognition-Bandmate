// The pitched voices of the browser synth, made straight from the browser's own audio nodes: a
// note is one to three oscillators, a volume envelope and, for some, a filter. Settings that
// change during a note are worked out once per block of samples where the ear can't tell. A synth
// library's voices do it for every sample, which took over half a processor core for four chords.

import { layerFor, nearestNote, type Layer, type Recording } from "./recordings";

interface Envelope {
  attack: number;
  decay: number;
  /** 0..1 of the peak, held until the note is let go. */
  sustain: number;
  release: number;
}

export interface Timbre {
  /** Volume in decibels. */
  volume: number;
  envelope: Envelope;
  wave: OscillatorType;
  /** Two oscillators this many cents apart instead of one, for a wider sound. */
  spread?: number;
  /** A second oscillator bends the pitch of the first, for bells and electric pianos. */
  fm?: { ratio: number; index: number; wave: OscillatorType; envelope: Envelope };
  /** A lowpass that opens by `octaves` above `base` (Hz) with its own envelope. */
  filter?: { base: number; octaves: number; q: number; envelope: Envelope };
}

export interface Playable {
  start(note: number, time: number, velocity: number): void;
  stop(note: number, time: number): void;
}

export const gainOf = (decibels: number) => 10 ** (decibels / 20);
const hertz = (note: number) => 440 * 2 ** ((note - 69) / 12);

/** setTargetAtTime's time constant for a fall that sounds finished after `seconds`. */
const constantFor = (seconds: number) => Math.max(0.001, Math.log(seconds + 1) / Math.log(200));

/** One run of an envelope on one parameter, from `low` up to `high`. */
class Shape {
  private readonly peakAt: number;
  private readonly hold: number;

  constructor(private readonly param: AudioParam, private readonly e: Envelope, private readonly low: number, private readonly high: number, private readonly startAt: number) {
    this.peakAt = startAt + e.attack;
    this.hold = low + (high - low) * e.sustain;
    param.setValueAtTime(low, startAt);
    param.linearRampToValueAtTime(high, this.peakAt);
    param.setTargetAtTime(this.hold, this.peakAt, constantFor(e.decay));
  }

  private at(time: number) {
    if (time <= this.startAt) return this.low;
    if (time < this.peakAt) return this.low + ((this.high - this.low) * (time - this.startAt)) / this.e.attack;
    return this.hold + (this.high - this.hold) * Math.exp((this.peakAt - time) / constantFor(this.e.decay));
  }

  release(time: number) {
    const { param } = this;
    const value = this.at(time);
    param.cancelScheduledValues(time);
    // Cancelling removes an attack still under way: draw the part of it that was heard.
    if (time < this.peakAt) param.linearRampToValueAtTime(value, Math.max(time, this.startAt));
    else param.setValueAtTime(value, time);
    param.setTargetAtTime(this.low, Math.max(time, this.startAt), constantFor(this.e.release));
  }
}

interface Note {
  oscillators: OscillatorNode[];
  shapes: Shape[];
}

export class Instrument implements Playable {
  private readonly playing = new Map<number, Note>();

  constructor(private readonly ctx: BaseAudioContext, private readonly timbre: Timbre, private readonly out: AudioNode) {}

  start(note: number, time: number, velocity: number) {
    this.stop(note, time);
    const { ctx, timbre } = this;
    const { fm, filter, spread } = timbre;
    const oscillators: OscillatorNode[] = [];
    const shapes: Shape[] = [];
    const oscillator = (type: OscillatorType, frequency: number, detune = 0) => {
      const o = new OscillatorNode(ctx, { type, frequency, detune });
      oscillators.push(o);
      return o;
    };

    const amp = new GainNode(ctx, { gain: 0 });
    shapes.push(new Shape(amp.gain, timbre.envelope, 0, velocity * gainOf(timbre.volume - (spread ? 4 : 0)), time));
    amp.connect(this.out);
    let into: AudioNode = amp;
    if (filter) {
      const steps = [0, 1].map(() => new BiquadFilterNode(ctx, { type: "lowpass", frequency: filter.base, Q: filter.q }));
      for (const f of steps) {
        f.frequency.automationRate = "k-rate";
        shapes.push(new Shape(f.frequency, filter.envelope, filter.base, filter.base * 2 ** filter.octaves, time));
      }
      steps[0].connect(steps[1]).connect(amp);
      into = steps[0];
    }

    const frequency = hertz(note);
    const carriers = spread ? [oscillator(timbre.wave, frequency, -spread / 2), oscillator(timbre.wave, frequency, spread / 2)] : [oscillator(timbre.wave, frequency)];
    carriers.forEach((c) => c.connect(into));
    if (fm) {
      const depth = new GainNode(ctx, { gain: 0 });
      shapes.push(new Shape(depth.gain, fm.envelope, 0, frequency * fm.index, time));
      oscillator(fm.wave, frequency * fm.ratio).connect(depth);
      carriers.forEach((c) => depth.connect(c.frequency));
    }
    oscillators.forEach((o) => o.start(time));
    carriers[0].onended = () => amp.disconnect(); // everything behind it goes with it
    this.playing.set(note, { oscillators, shapes });
  }

  stop(note: number, time: number) {
    const n = this.playing.get(note);
    if (!n) return;
    this.playing.delete(note);
    n.shapes.forEach((s) => s.release(time));
    n.oscillators.forEach((o) => o.stop(time + this.timbre.envelope.release * 1.2 + 0.05));
  }
}

/** One way of playing the instrument; each take is a set of recordings by MIDI note. */
export type PitchedLayer = Layer<ReadonlyMap<number, Recording>>;

/** Plays recordings of an instrument, each note from the recording nearest in pitch. */
export class SampledInstrument implements Playable {
  private readonly playing = new Map<number, { source: AudioBufferSourceNode; amp: GainNode }>();
  private notes = 0;

  /** `volume` is in decibels. */
  constructor(private readonly ctx: BaseAudioContext, private readonly layers: readonly PitchedLayer[], private readonly release: number, private readonly out: AudioNode, private readonly volume = 0) {}

  start(note: number, time: number, velocity: number) {
    this.stop(note, time);
    const { layer, gain } = layerFor(this.layers, velocity);
    const recordings = layer.takes[this.notes++ % layer.takes.length];
    const nearest = nearestNote(recordings.keys(), note);
    const { buffer, start } = recordings.get(nearest)!;
    const source = new AudioBufferSourceNode(this.ctx, { buffer, playbackRate: 2 ** ((note - nearest) / 12) });
    const amp = new GainNode(this.ctx, { gain: gain * gainOf(this.volume) });
    source.connect(amp).connect(this.out);
    source.onended = () => {
      amp.disconnect();
      if (this.playing.get(note)?.amp === amp) this.playing.delete(note);
    };
    source.start(time, start);
    this.playing.set(note, { source, amp });
  }

  stop(note: number, time: number) {
    const n = this.playing.get(note);
    if (!n) return;
    this.playing.delete(note);
    n.amp.gain.setTargetAtTime(0, time, constantFor(this.release));
    n.source.stop(time + this.release * 1.2);
  }
}

/** Two instruments playing the same notes together. */
export class Together implements Playable {
  constructor(private readonly instruments: readonly Playable[]) {}

  start(note: number, time: number, velocity: number) {
    this.instruments.forEach((i) => i.start(note, time, velocity));
  }

  stop(note: number, time: number) {
    this.instruments.forEach((i) => i.stop(note, time));
  }
}
