// The drum and percussion sounds of the browser synth (General MIDI note numbers). Each synth sound is
// made with Tone.js once, when the sound starts, and kept as a short recording. Playing a
// recording costs next to nothing; keeping a synthesizer running for every cymbal used about a
// sixth of a processor core even in silence, which is enough to make the music crackle.
import * as Tone from "tone";
import { layerFor, type Layer, type Recording } from "./recordings";

interface Sound {
  seconds: number;
  /** Plays the sound at the start of the recording, into `out`. */
  hit: (out: Tone.InputNode) => void;
  /** Made of noise: record a few takes, so that repeated hits don't sound stamped out. */
  noisy?: boolean;
}

const TAKES = 3;

const skin = (note: string, length: string, volume: number, pitchDecay: number, octaves: number, decay: number): Sound => ({
  seconds: decay + 0.2,
  hit: (out) =>
    void new Tone.MembraneSynth({ volume, pitchDecay, octaves, envelope: { attack: 0.001, decay, sustain: 0, release: 0.1 } }).connect(out).triggerAttackRelease(note, length, 0),
});

const noise = (type: "white" | "pink", volume: number, attack: number, decay: number, filter: { type: BiquadFilterType; frequency: number; Q?: number }): Sound => ({
  seconds: decay + 0.1,
  noisy: true,
  hit: (out) => void new Tone.NoiseSynth({ volume, noise: { type }, envelope: { attack, decay, sustain: 0 } }).chain(new Tone.Filter(filter), out).triggerAttackRelease(decay, 0),
});

const metal = (note: string, volume: number, decay: number, tone: { harmonicity: number; modulationIndex: number; resonance: number; octaves: number }): Sound => ({
  seconds: decay + 0.2,
  hit: (out) => void new Tone.MetalSynth({ volume, envelope: { attack: 0.001, decay, release: 0.1 }, ...tone }).connect(out).triggerAttackRelease(note, decay, 0),
});

const both = (a: Sound, b: Sound): Sound => ({
  seconds: Math.max(a.seconds, b.seconds),
  noisy: a.noisy || b.noisy,
  hit: (out) => {
    a.hit(out);
    b.hit(out);
  },
});

const cymbal = { harmonicity: 5.1, modulationIndex: 32, resonance: 6000, octaves: 1.5 };
const shaker = noise("white", -14, 0.002, 0.05, { type: "highpass", frequency: 6500 });

/** The kick stays out of the reverb; everything else goes through the percussion bus. */
export const KICK = 36;
const SOUNDS: Record<number, Sound> = {
  [KICK]: skin("C1", "8n", 4, 0.03, 6, 0.32),
  37: skin("G5", "32n", -8, 0.002, 1, 0.03), // rim
  38: both(noise("white", -4, 0.001, 0.16, { type: "highpass", frequency: 1800 }), skin("G3", "16n", -6, 0.01, 2, 0.12)), // snare
  39: noise("pink", -10, 0.003, 0.12, { type: "bandpass", frequency: 1500, Q: 1.2 }), // clap
  42: noise("white", -10, 0.001, 0.045, { type: "highpass", frequency: 7000 }), // closed hi-hat
  45: skin("G2", "8n", -4, 0.04, 2, 0.3), // toms
  46: noise("white", -12, 0.001, 0.3, { type: "highpass", frequency: 7000 }), // open hi-hat
  47: skin("C3", "8n", -4, 0.04, 2, 0.3),
  49: metal("C5", -20, 1.4, cymbal), // crash
  50: skin("F3", "8n", -4, 0.04, 2, 0.3),
  51: metal("E5", -26, 0.5, cymbal), // ride
  54: metal("C6", -26, 0.12, { harmonicity: 5.1, modulationIndex: 32, resonance: 5000, octaves: 1 }), // tambourine
  56: metal("G#5", -20, 0.16, { harmonicity: 1.5, modulationIndex: 4, resonance: 2500, octaves: 0.5 }), // cowbell
  62: skin("E4", "16n", -4, 0.012, 1.4, 0.22), // congas
  63: skin("C4", "16n", -4, 0.012, 1.4, 0.22),
  64: skin("G3", "16n", -4, 0.012, 1.4, 0.22),
  69: shaker,
  70: shaker,
  82: shaker,
};

/** What to play, by General MIDI note. */
export type DrumSounds = ReadonlyMap<number, readonly Layer<Recording>[]>;

/** Record every synth sound. */
export async function recordSynthDrums(sampleRate: number): Promise<DrumSounds> {
  const sounds = new Map<number, readonly Layer<Recording>[]>();
  const done = new Map<Sound, readonly Layer<Recording>[]>();
  for (const [note, sound] of Object.entries(SOUNDS)) {
    let layers = done.get(sound);
    if (!layers) {
      const takes: Recording[] = [];
      for (let k = 0; k < (sound.noisy ? TAKES : 1); k++) {
        const recorded = await Tone.Offline(() => sound.hit(Tone.getDestination()), sound.seconds, 1, sampleRate);
        takes.push({ buffer: recorded.get()!, start: 0 });
      }
      layers = [{ velocity: 1, level: 1, takes }];
      done.set(sound, layers);
    }
    sounds.set(Number(note), layers);
  }
  // Tone.js opens a sound output of its own as soon as it loads. Only the recordings needed it.
  if (!Tone.getContext().disposed) Tone.getContext().dispose();
  return sounds;
}

const CLOSED_HAT = 42;
const OPEN_HAT = 46;

export class DrumKit {
  private hits = 0;
  private openHat: GainNode | null = null;

  /** `sounds` can be swapped while it plays: hits already sounding finish. */
  constructor(private readonly ctx: BaseAudioContext, public sounds: DrumSounds, private readonly outputFor: (note: number) => AudioNode) {}

  play(note: number, time: number, velocity: number) {
    const layers = this.sounds.get(note);
    if (!layers) return;
    const { layer, gain } = layerFor(layers, velocity);
    const { buffer, start } = layer.takes[this.hits++ % layer.takes.length];
    const source = new AudioBufferSourceNode(this.ctx, { buffer });
    const amp = new GainNode(this.ctx, { gain });
    source.connect(amp).connect(this.outputFor(note));
    source.onended = () => amp.disconnect();
    source.start(time, start);
    if (note === CLOSED_HAT || note === OPEN_HAT) {
      this.openHat?.gain.setTargetAtTime(0, time, 0.02); // the cymbals close
      this.openHat = note === OPEN_HAT ? amp : null;
    }
  }
}
