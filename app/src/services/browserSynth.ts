// A pretend MIDI output that plays the contract in the browser with Tone.js. It takes the
// same bytes the DAW gets, so what you hear here is what Logic would be sent.
//   ch 1 pad, 2 keys, 3 bass, 4 drone, 5 rhythm bass, 6 riff/arp, 10 percussion,
//   16 control (scenes, stop all, macro CCs 20-23: intensity, brightness, space, movement)
import * as Tone from "tone";
import type { MidiSink } from "../core/midi/contract";

// Fetched into public/ by scripts/fetch-assets.mjs, so the piano works with no internet.
const SALAMANDER = `${import.meta.env.BASE_URL}samples/salamander/`;
const PIANO_SAMPLES: Record<string, string> = Object.fromEntries(
  ["A0", "C1", "D#1", "F#1", "A1", "C2", "D#2", "F#2", "A2", "C3", "D#3", "F#3", "A3", "C4", "D#4", "F#4", "A4", "C5", "D#5", "F#5", "A5", "C6", "D#6", "F#6", "A6"].map(
    (n) => [n, `${n.replace("#", "s")}.mp3`],
  ),
);

interface Playable {
  triggerAttack(note: number, time: number, velocity: number): unknown;
  triggerRelease(note: number, time: number): unknown;
}
interface Voice {
  synth: Playable;
  held: Set<number>;
}

const freq = (n: number) => Tone.Frequency(n, "midi").toFrequency();

export class BrowserSynth implements MidiSink {
  ready = false;
  keysKind = "";
  private suspended = false;
  private keys!: Tone.Sampler | Tone.PolySynth;
  private voices: Record<number, Voice> = {};
  private perc: Record<number, (t: number, v: number) => void> = {};
  private master!: Tone.Volume;
  private swell!: Tone.Volume;
  private reverb!: Tone.Reverb;
  private delay!: Tone.FeedbackDelay;
  private padFilter!: Tone.Filter;
  private padChorus!: Tone.Chorus;
  private keysTone!: Tone.Filter;
  private keysOut!: Tone.Volume;
  private droneFilter!: Tone.AutoFilter;
  private click!: Tone.MembraneSynth;

  constructor(private readonly onEvent: (text: string) => void = () => {}) {}

  /** Must be called from a click: browsers only start audio after a user gesture. */
  async start() {
    if (this.ready) return;
    if (Tone.getContext().rawContext.state === "closed") Tone.setContext(new Tone.Context()); // after a dispose (hot reload)
    await Tone.start();
    Tone.getContext().lookAhead = 0.02; // react fast to gestures

    this.master = new Tone.Volume(-6);
    this.swell = new Tone.Volume(-4); // the Intensity macro rides this
    const limiter = new Tone.Limiter(-1).toDestination();
    const comp = new Tone.Compressor({ threshold: -18, ratio: 3, attack: 0.02, release: 0.25 });
    this.swell.connect(this.master);
    this.master.chain(comp, limiter);
    this.reverb = new Tone.Reverb({ decay: 6, preDelay: 0.03, wet: 0.32 });
    await this.reverb.generate();
    this.reverb.connect(this.swell);
    this.delay = new Tone.FeedbackDelay({ delayTime: "8n.", feedback: 0.28, wet: 0.14 }).connect(this.reverb);

    // ch 1 pad: detuned saws, slow attack, filtered and chorused.
    this.padFilter = new Tone.Filter({ type: "lowpass", frequency: 1400, Q: 0.6 });
    this.padChorus = new Tone.Chorus({ frequency: 0.3, delayTime: 4, depth: 0.6, wet: 0.5 }).start();
    const pad = new Tone.PolySynth(Tone.Synth, {
      volume: -16,
      oscillator: { type: "fatsawtooth", count: 3, spread: 28 },
      envelope: { attack: 0.8, decay: 0.5, sustain: 0.85, release: 2.8 },
    });
    pad.maxPolyphony = 16;
    pad.chain(this.padFilter, new Tone.Filter({ type: "highpass", frequency: 150 }), this.padChorus, this.reverb);

    // ch 2 keys: an electric piano right away; the sampled grand piano takes over once it has loaded.
    this.keysOut = new Tone.Volume(-12).connect(this.delay);
    this.keysOut.connect(this.reverb);
    this.keysTone = new Tone.Filter({ type: "lowpass", frequency: 6000 });
    this.keys = new Tone.PolySynth(Tone.FMSynth, { harmonicity: 3, modulationIndex: 6, envelope: { attack: 0.005, decay: 1.2, sustain: 0.2, release: 1.2 } });
    this.keys.chain(this.keysTone, this.keysOut);
    this.keysKind = "electric piano (loading the piano samples)";
    this.loadPiano();

    // ch 3 bass: round sub, kept dry.
    const bass = new Tone.PolySynth(Tone.MonoSynth, {
      volume: -10,
      oscillator: { type: "fattriangle", count: 2, spread: 10 },
      filter: { type: "lowpass", Q: 1, rolloff: -24 },
      filterEnvelope: { attack: 0.01, decay: 0.4, sustain: 0.5, release: 0.6, baseFrequency: 120, octaves: 2.2 },
      envelope: { attack: 0.02, decay: 0.3, sustain: 0.9, release: 0.6 },
    }).connect(this.swell);

    // ch 4 drone: slow, breathing FM texture with a moving filter.
    this.droneFilter = new Tone.AutoFilter({ frequency: 0.07, baseFrequency: 180, octaves: 3.5, depth: 0.8, wet: 1 }).start();
    const drone = new Tone.PolySynth(Tone.FMSynth, {
      volume: -14,
      harmonicity: 1.001,
      modulationIndex: 2.5,
      oscillator: { type: "sine" },
      modulation: { type: "triangle" },
      envelope: { attack: 3, decay: 1, sustain: 1, release: 4 },
      modulationEnvelope: { attack: 4, decay: 2, sustain: 0.7, release: 4 },
    });
    drone.chain(this.droneFilter, this.reverb);

    // ch 5 rhythm bass: plucky, punchy.
    const rbass = new Tone.PolySynth(Tone.MonoSynth, {
      volume: -11,
      oscillator: { type: "sawtooth" },
      filter: { type: "lowpass", Q: 3, rolloff: -24 },
      filterEnvelope: { attack: 0.005, decay: 0.18, sustain: 0.2, release: 0.2, baseFrequency: 140, octaves: 3 },
      envelope: { attack: 0.005, decay: 0.2, sustain: 0.6, release: 0.12 },
    }).connect(this.swell);

    // ch 6 riff / arpeggio: bell-like pluck.
    const riff = new Tone.PolySynth(Tone.FMSynth, {
      volume: -17,
      harmonicity: 2,
      modulationIndex: 4,
      envelope: { attack: 0.003, decay: 0.4, sustain: 0.1, release: 0.5 },
      modulationEnvelope: { attack: 0.002, decay: 0.2, sustain: 0, release: 0.2 },
    });
    riff.chain(this.keysTone);

    // ch 10 percussion (General MIDI drum notes).
    const percBus = new Tone.Volume(-8).connect(this.swell);
    percBus.connect(this.reverb);
    const shaker = new Tone.NoiseSynth({ volume: -14, noise: { type: "white" }, envelope: { attack: 0.002, decay: 0.05, sustain: 0 } });
    shaker.chain(new Tone.Filter({ type: "highpass", frequency: 6500 }), percBus);
    const conga = new Tone.MembraneSynth({ volume: -4, pitchDecay: 0.012, octaves: 1.4, envelope: { attack: 0.001, decay: 0.22, sustain: 0, release: 0.1 } }).connect(percBus);
    const clap = new Tone.NoiseSynth({ volume: -10, noise: { type: "pink" }, envelope: { attack: 0.003, decay: 0.12, sustain: 0 } });
    clap.chain(new Tone.Filter({ type: "bandpass", frequency: 1500, Q: 1.2 }), percBus);
    const tamb = new Tone.MetalSynth({ volume: -26, envelope: { attack: 0.001, decay: 0.12, release: 0.05 }, harmonicity: 5.1, resonance: 5000, octaves: 1 }).connect(percBus);
        // The drum kit.
    const kick = new Tone.MembraneSynth({ volume: 4, pitchDecay: 0.03, octaves: 6, envelope: { attack: 0.001, decay: 0.32, sustain: 0, release: 0.1 } }).connect(this.swell);
    const tom = new Tone.MembraneSynth({ volume: -4, pitchDecay: 0.04, octaves: 2, envelope: { attack: 0.001, decay: 0.3, sustain: 0, release: 0.1 } }).connect(percBus);
    const snareWires = new Tone.NoiseSynth({ volume: -4, noise: { type: "white" }, envelope: { attack: 0.001, decay: 0.16, sustain: 0 } });
    snareWires.chain(new Tone.Filter({ type: "highpass", frequency: 1800 }), percBus);
    const snareSkin = new Tone.MembraneSynth({ volume: -6, pitchDecay: 0.01, octaves: 2, envelope: { attack: 0.001, decay: 0.12, sustain: 0, release: 0.05 } }).connect(percBus);
    const rim = new Tone.MembraneSynth({ volume: -8, pitchDecay: 0.002, octaves: 1, envelope: { attack: 0.001, decay: 0.03, sustain: 0, release: 0.02 } }).connect(percBus);
    const hatTone = new Tone.Filter({ type: "highpass", frequency: 7000 }).connect(percBus);
    const hat = new Tone.NoiseSynth({ volume: -10, noise: { type: "white" }, envelope: { attack: 0.001, decay: 0.045, sustain: 0 } }).connect(hatTone);
    const openHat = new Tone.NoiseSynth({ volume: -12, noise: { type: "white" }, envelope: { attack: 0.001, decay: 0.3, sustain: 0 } }).connect(hatTone);
    const cymbal = (volume: number, decay: number) => new Tone.MetalSynth({ volume, envelope: { attack: 0.001, decay, release: 0.2 }, harmonicity: 5.1, modulationIndex: 32, resonance: 6000, octaves: 1.5 }).connect(percBus);
    const crash = cymbal(-20, 1.4);
    const ride = cymbal(-26, 0.5);
    const bell = new Tone.MetalSynth({ volume: -20, envelope: { attack: 0.001, decay: 0.16, release: 0.05 }, harmonicity: 1.5, modulationIndex: 4, resonance: 2500, octaves: 0.5 }).connect(percBus);
    // One voice each, and Tone refuses two hits of one voice at the same moment: nudge the later one.
    const last = new Map<object, number>();
    const after = (voice: object, t: number) => {
      const at = Math.max(t, (last.get(voice) ?? 0) + 0.002);
      last.set(voice, at);
      return at;
    };
    const drum = (voice: Tone.MembraneSynth | Tone.MetalSynth, note: string, length: string) => (t: number, v: number) => void voice.triggerAttackRelease(note, length, after(voice, t), v);
    const noise = (voice: Tone.NoiseSynth, length: string) => (t: number, v: number) => void voice.triggerAttackRelease(length, after(voice, t), v);
    this.perc = {
      36: drum(kick, "C1", "8n"),
      37: drum(rim, "G5", "32n"),
      38: (t, v) => {
        noise(snareWires, "16n")(t, v);
        drum(snareSkin, "G3", "16n")(t, v);
      },
      42: noise(hat, "32n"), 46: noise(openHat, "8n"),
      45: drum(tom, "G2", "8n"), 47: drum(tom, "C3", "8n"), 50: drum(tom, "F3", "8n"),
      49: drum(crash, "C5", "2n"), 51: drum(ride, "E5", "8n"), 56: drum(bell, "G#5", "16n"),
      69: noise(shaker, "32n"), 70: noise(shaker, "32n"), 82: noise(shaker, "32n"),
      62: drum(conga, "E4", "16n"), 63: drum(conga, "C4", "16n"), 64: drum(conga, "G3", "16n"),
      39: noise(clap, "16n"), 54: drum(tamb, "C6", "32n"),
    };

    const voice = (synth: () => Tone.PolySynth | Tone.Sampler): Voice => ({
      synth: { triggerAttack: (n, t, v) => synth().triggerAttack(freq(n), t, v), triggerRelease: (n, t) => synth().triggerRelease(freq(n), t) },
      held: new Set(),
    });
    this.voices = { 0: voice(() => pad), 1: voice(() => this.keys), 2: voice(() => bass), 3: voice(() => drone), 4: voice(() => rbass), 5: voice(() => riff) };

    this.click = new Tone.MembraneSynth({ volume: -18, octaves: 2, envelope: { attack: 0.001, decay: 0.08, sustain: 0 } }).connect(this.master);
    this.ready = true;
    if (this.suspended) await this.setSuspended(true);
  }

  /** Swap the electric piano for the local grand piano samples, if they are there. */
  private loadPiano() {
    const sampler = new Tone.Sampler({
      urls: PIANO_SAMPLES,
      baseUrl: SALAMANDER,
      release: 1.2,
      onload: () => {
        const old = this.keys;
        this.voices[1].held.forEach((n) => this.voices[1].synth.triggerRelease(n, Tone.now()));
        this.voices[1].held.clear();
        sampler.chain(this.keysTone, this.keysOut);
        this.keys = sampler;
        old.dispose();
        this.keysKind = "piano";
        this.onEvent("Piano samples loaded.");
      },
      onerror: () => {
        this.keysKind = "electric piano (piano samples missing: run npm run dev once with internet)";
        this.onEvent(this.keysKind);
        sampler.dispose();
      },
    });
  }

  /** Close the audio context: every voice and effect stops. */
  dispose() {
    this.ready = false;
    Tone.getContext().dispose();
  }

  setMuted(m: boolean) {
    if (this.master) this.master.mute = m;
  }

  /**
   * Switch the whole synth off while the DAW makes the sound: release its notes and suspend the
   * audio context, so no voice, reverb or chorus renders on the machine that also runs the DAW.
   */
  async setSuspended(off: boolean) {
    this.suspended = off;
    if (!this.ready) return;
    const ctx = Tone.getContext();
    if (off) {
      Object.values(this.voices).forEach((v) => {
        v.held.forEach((n) => v.synth.triggerRelease(n, Tone.now()));
        v.held.clear();
      });
      await (ctx.rawContext as AudioContext).suspend();
    } else await ctx.resume();
  }

  metronome(accent: boolean) {
    if (this.ready && !this.suspended) this.click.triggerAttackRelease(accent ? "C5" : "G4", "32n");
  }

  /** Web MIDI style: bytes, and an optional performance.now() timestamp. */
  send(bytes: number[], timestamp?: number) {
    if (!this.ready || this.suspended) return;
    const [status, d1 = 0, d2 = 0] = bytes;
    const type = status & 0xf0;
    const ch = status & 0x0f;
    if (ch === 15) return this.control(type, d1, d2);
    const t = Tone.now() + (timestamp ? Math.max(0, (timestamp - performance.now()) / 1000) : 0);
    if (ch === 9) {
      if (type === 0x90 && d2 > 0) this.perc[d1]?.(t, d2 / 127);
      return;
    }
    const v = this.voices[ch];
    if (!v) return;
    if (type === 0x90 && d2 > 0) {
      if (v.held.has(d1)) v.synth.triggerRelease(d1, t);
      v.synth.triggerAttack(d1, t, d2 / 127);
      v.held.add(d1);
    } else if (type === 0x80 || type === 0x90) {
      if (v.held.delete(d1)) v.synth.triggerRelease(d1, t);
    } else if (type === 0xb0 && (d1 === 123 || d1 === 120)) {
      v.held.forEach((n) => v.synth.triggerRelease(n, t));
      v.held.clear();
    }
  }

  private control(type: number, d1: number, d2: number) {
    if (type === 0x90 && d2 > 0) {
      if (d1 >= 36 && d1 <= 43) this.onEvent(`scene ${d1 - 35} (only does something in the DAW)`);
      if (d1 === 48) this.onEvent("stop all (in the DAW, this stops Live Loops)");
      return;
    }
    if (type !== 0xb0 || d1 < 20 || d1 > 23) return;
    const t = d2 / 127;
    if (d1 === 20) {
      // Intensity: louder and more open.
      this.swell.volume.rampTo(-16 + t * 16, 0.12);
      this.padFilter.frequency.rampTo(500 + t * t * 5000, 0.12);
    } else if (d1 === 21) {
      // Brightness: tone of keys/riff and pad resonance.
      this.keysTone.frequency.rampTo(800 + t * t * 9000, 0.12);
      this.padFilter.Q.rampTo(0.5 + t * 4, 0.2);
    } else if (d1 === 22) {
      // Space: reverb and delay.
      this.reverb.wet.rampTo(0.08 + t * 0.6, 0.2);
      this.delay.wet.rampTo(t * 0.35, 0.2);
    } else {
      // Movement: speed of the drone filter and pad chorus.
      this.droneFilter.frequency.rampTo(0.03 + t * t * 1.5, 0.3);
      this.padChorus.frequency.rampTo(0.1 + t * 2.5, 0.3);
    }
  }
}
