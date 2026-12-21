// BrowserSynthOutput: a pretend MIDI output port that plays the Bandmate MIDI contract in the
// browser with Tone.js. It has the same `send(bytes)` method as a Web MIDI MIDIOutput, so
// BandmateMidiEngine drives it unchanged: what you hear here is exactly the MIDI that Logic
// would get. Swap it for the real "Bandmate" port (or send to both) and nothing else moves.
//
// Channels follow CONTRACT in ../midi-bridge/midiEngine.js:
//   1 pad, 2 keys, 3 bass, 4 drone, 5 rhythm bass, 6 riff/arp, 10 percussion,
//   16 control (scenes, stop all, macro CCs 20-23: intensity, brightness, space, movement)

import * as Tone from "https://cdn.jsdelivr.net/npm/tone@15.1.22/+esm";

const SALAMANDER = "https://tonejs.github.io/audio/salamander/";
const PIANO_SAMPLES = {
  A0: "A0.mp3", C1: "C1.mp3", "D#1": "Ds1.mp3", "F#1": "Fs1.mp3", A1: "A1.mp3",
  C2: "C2.mp3", "D#2": "Ds2.mp3", "F#2": "Fs2.mp3", A2: "A2.mp3", C3: "C3.mp3",
  "D#3": "Ds3.mp3", "F#3": "Fs3.mp3", A3: "A3.mp3", C4: "C4.mp3", "D#4": "Ds4.mp3",
  "F#4": "Fs4.mp3", A4: "A4.mp3", C5: "C5.mp3", "D#5": "Ds5.mp3", "F#5": "Fs5.mp3",
  A5: "A5.mp3", C6: "C6.mp3", "D#6": "Ds6.mp3", "F#6": "Fs6.mp3", A6: "A6.mp3",
};

const freq = (n) => Tone.Frequency(n, "midi").toFrequency();

export class BrowserSynthOutput {
  constructor({ onEvent = () => {} } = {}) {
    this.name = "In-browser synth";
    this.onEvent = onEvent; // (text) => void, for scene/stop messages that make no sound
    this.ready = false;
    this.muted = false;
    this.voices = {}; // channel (0-based) -> { synth, held:Set, kind }
  }

  /** Must be called from a click (browsers only start audio after a user gesture). */
  async start() {
    await Tone.start();
    const ctx = Tone.getContext();
    ctx.lookAhead = 0.02; // react fast to gestures

    this.master = new Tone.Volume(-6);
    this.swell = new Tone.Volume(-4); // macro 1 (intensity) rides this
    const limiter = new Tone.Limiter(-1).toDestination();
    const comp = new Tone.Compressor({ threshold: -18, ratio: 3, attack: 0.02, release: 0.25 });
    this.swell.connect(this.master);
    this.master.chain(comp, limiter);

    this.reverb = new Tone.Reverb({ decay: 6, preDelay: 0.03, wet: 0.32 });
    await this.reverb.generate();
    this.reverb.connect(this.swell);
    this.delay = new Tone.FeedbackDelay({ delayTime: "8n.", feedback: 0.28, wet: 0.14 }).connect(this.reverb);
    const delay = this.delay;

    // ch 1 Pad: detuned saws, slow attack, filtered and chorused.
    this.padFilter = new Tone.Filter({ type: "lowpass", frequency: 1400, Q: 0.6 });
    const padChorus = this.padChorus = new Tone.Chorus({ frequency: 0.3, delayTime: 4, depth: 0.6, wet: 0.5 }).start();
    const padHp = new Tone.Filter({ type: "highpass", frequency: 150 });
    const pad = new Tone.PolySynth(Tone.Synth, {
      maxPolyphony: 16,
      volume: -16,
      oscillator: { type: "fatsawtooth", count: 3, spread: 28 },
      envelope: { attack: 0.8, decay: 0.5, sustain: 0.85, release: 2.8 },
    });
    pad.chain(this.padFilter, padHp, padChorus, this.reverb);

    // ch 2 Keys: sampled grand piano (falls back to an electric piano synth if offline).
    const keysOut = new Tone.Volume(-12).connect(delay);
    keysOut.connect(this.reverb);
    this.keysTone = new Tone.Filter({ type: "lowpass", frequency: 6000 });
    let keys;
    try {
      keys = await new Promise((resolve, reject) => {
        const s = new Tone.Sampler({ urls: PIANO_SAMPLES, baseUrl: SALAMANDER, release: 1.2, onload: () => resolve(s), onerror: reject });
        setTimeout(() => reject(new Error("piano samples timed out")), 15000);
      });
      this.keysKind = "piano";
    } catch (e) {
      keys = new Tone.PolySynth(Tone.FMSynth, {
        harmonicity: 3, modulationIndex: 6,
        envelope: { attack: 0.005, decay: 1.2, sustain: 0.2, release: 1.2 },
      });
      this.keysKind = "electric piano (samples failed to load)";
    }
    keys.chain(this.keysTone, keysOut);

    // ch 3 Bass: round sub with a little grit, kept dry.
    const bass = new Tone.PolySynth(Tone.MonoSynth, {
      maxPolyphony: 4,
      volume: -10,
      oscillator: { type: "fattriangle", count: 2, spread: 10 },
      filter: { type: "lowpass", Q: 1, rolloff: -24 },
      filterEnvelope: { attack: 0.01, decay: 0.4, sustain: 0.5, release: 0.6, baseFrequency: 120, octaves: 2.2 },
      envelope: { attack: 0.02, decay: 0.3, sustain: 0.9, release: 0.6 },
    });
    bass.connect(this.swell);

    // ch 4 Drone: slow, breathing FM texture with a moving filter.
    const droneFilter = this.droneFilter = new Tone.AutoFilter({ frequency: 0.07, baseFrequency: 180, octaves: 3.5, depth: 0.8, wet: 1 }).start();
    const drone = new Tone.PolySynth(Tone.FMSynth, {
      maxPolyphony: 8,
      volume: -14,
      harmonicity: 1.001,
      modulationIndex: 2.5,
      oscillator: { type: "sine" },
      modulation: { type: "triangle" },
      envelope: { attack: 3, decay: 1, sustain: 1, release: 4 },
      modulationEnvelope: { attack: 4, decay: 2, sustain: 0.7, release: 4 },
    });
    drone.chain(droneFilter, this.reverb);

    // ch 5 Rhythm bass: plucky, punchy.
    const rbass = new Tone.PolySynth(Tone.MonoSynth, {
      maxPolyphony: 4, volume: -11,
      oscillator: { type: "sawtooth" },
      filter: { type: "lowpass", Q: 3, rolloff: -24 },
      filterEnvelope: { attack: 0.005, decay: 0.18, sustain: 0.2, release: 0.2, baseFrequency: 140, octaves: 3 },
      envelope: { attack: 0.005, decay: 0.2, sustain: 0.6, release: 0.12 },
    });
    rbass.connect(this.swell);

    // ch 6 Riff / arpeggio: bell-like pluck into the delay.
    const riff = new Tone.PolySynth(Tone.FMSynth, {
      maxPolyphony: 8, volume: -17, harmonicity: 2, modulationIndex: 4,
      envelope: { attack: 0.003, decay: 0.4, sustain: 0.1, release: 0.5 },
      modulationEnvelope: { attack: 0.002, decay: 0.2, sustain: 0, release: 0.2 },
    });
    riff.chain(this.keysTone);

    // ch 10 Percussion (General MIDI drum notes): shaker, congas, clap, tambourine.
    const percBus = new Tone.Volume(-8).connect(this.swell);
    percBus.connect(this.reverb);
    const shaker = new Tone.NoiseSynth({ volume: -14, noise: { type: "white" }, envelope: { attack: 0.002, decay: 0.05, sustain: 0 } });
    shaker.chain(new Tone.Filter({ type: "highpass", frequency: 6500 }), percBus);
    const conga = new Tone.MembraneSynth({ volume: -4, pitchDecay: 0.012, octaves: 1.4, envelope: { attack: 0.001, decay: 0.22, sustain: 0, release: 0.1 } }).connect(percBus);
    const clap = new Tone.NoiseSynth({ volume: -10, noise: { type: "pink" }, envelope: { attack: 0.003, decay: 0.12, sustain: 0 } });
    clap.chain(new Tone.Filter({ type: "bandpass", frequency: 1500, Q: 1.2 }), percBus);
    const tamb = new Tone.MetalSynth({ volume: -26, envelope: { attack: 0.001, decay: 0.12, release: 0.05 }, harmonicity: 5.1, resonance: 5000, octaves: 1 }).connect(percBus);
    this.perc = {
      70: (t, v) => shaker.triggerAttackRelease("32n", t, v), 82: (t, v) => shaker.triggerAttackRelease("32n", t, v), 69: (t, v) => shaker.triggerAttackRelease("32n", t, v),
      62: (t, v) => conga.triggerAttackRelease("E4", "16n", t, v), 63: (t, v) => conga.triggerAttackRelease("C4", "16n", t, v), 64: (t, v) => conga.triggerAttackRelease("G3", "16n", t, v),
      39: (t, v) => clap.triggerAttackRelease("16n", t, v), 54: (t, v) => tamb.triggerAttackRelease("C6", "32n", t, v),
    };

    this.voices = {
      0: { synth: pad, held: new Set(), kind: "pad" },
      1: { synth: keys, held: new Set(), kind: "keys" },
      2: { synth: bass, held: new Set(), kind: "bass" },
      3: { synth: drone, held: new Set(), kind: "drone" },
      4: { synth: rbass, held: new Set(), kind: "rbass" },
      5: { synth: riff, held: new Set(), kind: "riff" },
    };

    this.click = new Tone.MembraneSynth({ volume: -18, octaves: 2, envelope: { attack: 0.001, decay: 0.08, sustain: 0 } }).connect(this.master);
    this.ready = true;
  }

  setMuted(m) {
    this.muted = m;
    if (this.master) this.master.mute = m;
  }

  metronome(accent) {
    if (this.ready) this.click.triggerAttackRelease(accent ? "C5" : "G4", "32n");
  }

  /** Web MIDI style: an array of bytes, and an optional performance.now() timestamp. */
  send(bytes, timestamp) {
    if (!this.ready) return;
    const [status, d1 = 0, d2 = 0] = bytes;
    const type = status & 0xf0;
    const ch = status & 0x0f;
    if (ch === 15) return this._control(type, d1, d2);
    const now = Tone.now() + (timestamp ? Math.max(0, (timestamp - performance.now()) / 1000) : 0);
    if (ch === 9) {
      if (type === 0x90 && d2 > 0) this.perc[d1]?.(now, d2 / 127);
      return;
    }
    const v = this.voices[ch];
    if (!v) return;
    if (type === 0x90 && d2 > 0) {
      if (v.held.has(d1)) v.synth.triggerRelease(freq(d1), now);
      v.synth.triggerAttack(freq(d1), now, d2 / 127);
      v.held.add(d1);
    } else if (type === 0x80 || (type === 0x90 && d2 === 0)) {
      if (v.held.delete(d1)) v.synth.triggerRelease(freq(d1), now);
    } else if (type === 0xb0 && (d1 === 123 || d1 === 120)) {
      v.held.forEach((n) => v.synth.triggerRelease(freq(n), now));
      v.held.clear();
    }
  }

  _control(type, d1, d2) {
    if (type === 0x90 && d2 > 0) {
      if (d1 >= 36 && d1 <= 43) this.onEvent(`scene ${d1 - 35} (only does something in the DAW)`);
      if (d1 === 48) this.onEvent("Stop All Clips (only does something in the DAW)");
    } else if (type === 0xb0 && d1 >= 20 && d1 <= 23) {
      // The four macros, standing in for the DAW's mapped macro knobs.
      const t = d2 / 127;
      if (d1 === 20) {
        // Intensity: louder and more open, the "swell".
        this.swell.volume.rampTo(-16 + t * 16, 0.12);
        this.padFilter.frequency.rampTo(500 + t * t * 5000, 0.12);
      } else if (d1 === 21) {
        // Brightness: tone of the keys/riff and pad filter resonance.
        this.keysTone.frequency.rampTo(800 + t * t * 9000, 0.12);
        this.padFilter.Q.rampTo(0.5 + t * 4, 0.2);
      } else if (d1 === 22) {
        // Space: reverb and delay amount.
        this.reverb.wet.rampTo(0.08 + t * 0.6, 0.2);
        this.delay.wet.rampTo(t * 0.35, 0.2);
      } else if (d1 === 23) {
        // Movement: speed and depth of the drone filter and pad chorus.
        this.droneFilter.frequency.rampTo(0.03 + t * t * 1.5, 0.3);
        this.padChorus.frequency.rampTo(0.1 + t * 2.5, 0.3);
      }
    }
  }
}
