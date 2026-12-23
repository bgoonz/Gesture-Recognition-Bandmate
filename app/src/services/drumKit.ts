// The drum and percussion sounds of the browser synth (General MIDI note numbers). Each one is
// made with Tone.js once, when the sound starts, and kept as a short recording. Playing a
// recording costs next to nothing; keeping a synthesizer running for every cymbal used about a
// sixth of a processor core even in silence, which is enough to make the music crackle.
import * as Tone from "tone";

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

export class DrumKit {
  private readonly takes = new Map<number, AudioBuffer[]>();
  private hits = 0;

  constructor(private readonly ctx: AudioContext, private readonly outputFor: (note: number) => AudioNode) {}

  /** Record every sound. */
  async load() {
    const done = new Map<Sound, AudioBuffer[]>();
    for (const [note, sound] of Object.entries(SOUNDS)) {
      let takes = done.get(sound);
      if (!takes) {
        takes = [];
        for (let k = 0; k < (sound.noisy ? TAKES : 1); k++) takes.push((await Tone.Offline(() => sound.hit(Tone.getDestination()), sound.seconds, 1, this.ctx.sampleRate)).get()!);
        done.set(sound, takes);
      }
      this.takes.set(Number(note), takes);
    }
    // Tone.js opens a sound output of its own as soon as it loads. Only the recordings needed it.
    if (!Tone.getContext().disposed) Tone.getContext().dispose();
  }

  play(note: number, time: number, velocity: number) {
    const takes = this.takes.get(note);
    if (!takes) return;
    const source = new AudioBufferSourceNode(this.ctx, { buffer: takes[this.hits++ % takes.length] });
    const amp = new GainNode(this.ctx, { gain: velocity });
    source.connect(amp).connect(this.outputFor(note));
    source.onended = () => amp.disconnect();
    source.start(time);
  }
}
