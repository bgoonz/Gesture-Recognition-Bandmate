// A pretend MIDI output that plays the contract in the browser. It takes the
// same bytes the DAW gets, so what you hear here is what Logic would be sent.
//   ch 1 pad, 2 keys, 3 bass, 4 drone, 5 rhythm bass, 6 riff/arp, 10 percussion,
//   16 control (scenes, stop all, macro CCs 20-23: intensity, brightness, space, movement)
import type { MidiSink } from "../core/midi/contract";
import { loadBand, type Band } from "./bandSounds";
import { DrumKit, KICK, recordSynthDrums, type DrumSounds } from "./drumKit";
import { chorus, echo, glide, reverb, type Effect } from "./effects";
import { gainOf, Instrument, SampledInstrument, Together, type Playable, type Timbre } from "./instrument";
import { loadRecording } from "./recordings";

// Fetched into public/ by scripts/fetch-assets.mjs, so the piano works with no internet.
const SALAMANDER = `${import.meta.env.BASE_URL}samples/salamander/`;
/** The recorded piano notes (MIDI numbers): every third one, A0 to A6. */
const PIANO_NOTES = Array.from({ length: 25 }, (_, i) => 21 + i * 3);
const pianoFile = (note: number) => `${["C", "Cs", "D", "Ds", "E", "F", "Fs", "G", "Gs", "A", "As", "B"][note % 12]}${Math.floor(note / 12) - 1}.mp3`;

/** A slightly bigger sound buffer than the browser's smallest, so a busy computer doesn't make it crackle. */
const BUFFER_SECONDS = 0.04;
/** Notes without a time start this much later, so they are never late. */
const HEAD_START = 0.02;

/** Slow, wide and soft. */
const PAD: Timbre = { volume: -20.5, wave: "sawtooth", spread: 24, envelope: { attack: 0.8, decay: 0.5, sustain: 0.85, release: 2.8 } };
/** An electric piano, until the recorded piano has loaded. */
const KEYS: Timbre = {
  volume: -10,
  wave: "sine",
  fm: { ratio: 3, index: 3, wave: "sine", envelope: { attack: 0.005, decay: 0.8, sustain: 0.2, release: 0.5 } },
  envelope: { attack: 0.005, decay: 1.2, sustain: 0.2, release: 1.2 },
};
/** A round sub. */
const BASS: Timbre = {
  volume: -12,
  wave: "triangle",
  spread: 10,
  filter: { base: 120, octaves: 1.7, q: 1, envelope: { attack: 0.01, decay: 0.4, sustain: 0.5, release: 0.6 } },
  envelope: { attack: 0.02, decay: 0.3, sustain: 0.9, release: 0.6 },
};
/** Under the recorded bass, whose notes die away: swells in as they do, for as long as the chord is held. */
const BASS_SWELL: Timbre = { ...BASS, envelope: { ...BASS.envelope, attack: 1.5 } };
/** A slow, breathing texture. */
const DRONE: Timbre = {
  volume: -26,
  wave: "sine",
  fm: { ratio: 1.001, index: 1.3, wave: "triangle", envelope: { attack: 4, decay: 2, sustain: 0.7, release: 4 } },
  envelope: { attack: 3, decay: 1, sustain: 1, release: 4 },
};
/** Plucky and punchy. */
const RHYTHM_BASS: Timbre = {
  volume: -11,
  wave: "sawtooth",
  filter: { base: 140, octaves: 3, q: 3, envelope: { attack: 0.005, decay: 0.18, sustain: 0.2, release: 0.2 } },
  envelope: { attack: 0.005, decay: 0.2, sustain: 0.6, release: 0.12 },
};
/** A bell-like pluck. */
const RIFF: Timbre = {
  volume: -27.5,
  wave: "sine",
  fm: { ratio: 2, index: 1.5, wave: "square", envelope: { attack: 0.002, decay: 0.2, sustain: 0, release: 0.2 } },
  envelope: { attack: 0.003, decay: 0.4, sustain: 0.1, release: 0.5 },
};
const CLICK: Timbre = { volume: -18, wave: "sine", envelope: { attack: 0.001, decay: 0.08, sustain: 0, release: 0.05 } };

/** Decibels at which the recordings are as loud as the synth sounds they replace. */
const RECORDED_VOLUME = { bass: 0, rhythmBass: -4, riff: -25 };

interface Voice {
  instrument: Playable;
  /** Notes sounding, with what plays them: the instrument may be swapped before they end. */
  held: Map<number, Playable>;
}
/** The voices with a recorded version, by MIDI channel. */
const BASS_CHANNEL = 2;
const RHYTHM_BASS_CHANNEL = 4;
const RIFF_CHANNEL = 5;

export class BrowserSynth implements MidiSink {
  ready = false;
  keysKind = "";
  private suspended = false;
  private recorded = false;
  private synthBand!: { drums: DrumSounds; bass: Playable; rhythmBass: Playable; riff: Playable };
  private recordedBand: typeof this.synthBand | null = null;
  private loadingBand = false;
  private ctx!: AudioContext;
  private voices: Record<number, Voice> = {};
  private drums!: DrumKit;
  private master!: GainNode;
  /** The last step before the speakers. */
  private output!: AudioNode;
  private tap: MediaStreamAudioDestinationNode | null = null;
  private swell!: GainNode;
  private reverb!: Effect;
  private delay!: Effect;
  private padFilter!: BiquadFilterNode;
  private padChorus!: ReturnType<typeof chorus>;
  private keysTone!: BiquadFilterNode;
  private droneDrift!: OscillatorNode;
  private click!: Instrument;

  constructor(private readonly onEvent: (text: string) => void = () => {}) {}

  /** Must be called from a click: browsers only start audio after a user gesture. */
  async start() {
    if (this.ready) return;
    const ctx = (this.ctx = new AudioContext({ latencyHint: BUFFER_SECONDS }));
    await ctx.resume();
    const filter = (type: BiquadFilterType, frequency: number, Q = 1) => new BiquadFilterNode(ctx, { type, frequency, Q });
    const volume = (decibels: number) => new GainNode(ctx, { gain: gainOf(decibels) });

    this.swell = volume(-4); // the Intensity macro rides this
    this.master = volume(-6);
    this.output = this.swell
      .connect(this.master)
      .connect(new DynamicsCompressorNode(ctx, { threshold: -18, ratio: 3, attack: 0.02, release: 0.25 }))
      .connect(new DynamicsCompressorNode(ctx, { threshold: -1, ratio: 20, attack: 0.003, release: 0.01, knee: 0 })); // a limiter
    this.output.connect(ctx.destination);
    this.reverb = reverb(ctx, 3, 0.32);
    this.reverb.output.connect(this.swell);
    this.delay = echo(ctx, 0.375, 0.28, 0.14);
    this.delay.output.connect(this.reverb.input);

    this.padFilter = filter("lowpass", 1400, 0.6);
    this.padChorus = chorus(ctx, 0.3, 0.5);
    this.padFilter.connect(filter("highpass", 150)).connect(this.padChorus.input);
    this.padChorus.output.connect(this.reverb.input);

    this.keysTone = filter("lowpass", 6000);
    const keysOut = volume(-12);
    this.keysTone.connect(keysOut).connect(this.delay.input);
    keysOut.connect(this.reverb.input);
    this.keysKind = "electric piano (loading the piano samples)";

    // The drone's filter opens and closes slowly.
    const droneFilter = filter("lowpass", 1100);
    droneFilter.frequency.automationRate = "k-rate";
    this.droneDrift = new OscillatorNode(ctx, { frequency: 0.07 });
    this.droneDrift.connect(new GainNode(ctx, { gain: 900 })).connect(droneFilter.frequency);
    this.droneDrift.start();
    droneFilter.connect(this.reverb.input);

    const percussion = volume(-8);
    percussion.connect(this.swell);
    percussion.connect(this.reverb.input);
    this.drums = new DrumKit(ctx, await recordSynthDrums(ctx.sampleRate), (note) => (note === KICK ? this.swell : percussion));

    // By MIDI channel; the basses stay dry.
    const voice = (timbre: Timbre, out: AudioNode): Voice => ({ instrument: new Instrument(ctx, timbre, out), held: new Map() });
    this.voices = { 0: voice(PAD, this.padFilter), 1: voice(KEYS, this.keysTone), 2: voice(BASS, this.swell), 3: voice(DRONE, droneFilter), 4: voice(RHYTHM_BASS, this.swell), 5: voice(RIFF, this.keysTone) };
    this.click = new Instrument(ctx, CLICK, this.master);
    const instrument = (channel: number) => this.voices[channel].instrument;
    this.synthBand = { drums: this.drums.sounds, bass: instrument(BASS_CHANNEL), rhythmBass: instrument(RHYTHM_BASS_CHANNEL), riff: instrument(RIFF_CHANNEL) };

    this.ready = true;
    void this.loadPiano().then(() => this.syncBand());
    if (this.suspended) await this.setSuspended(true);
  }

  /** Swap the electric piano for the recorded grand piano, if the recordings are there. */
  private async loadPiano() {
    try {
      const notes = new Map(await Promise.all(PIANO_NOTES.map(async (note) => [note, await loadRecording(this.ctx, SALAMANDER + pianoFile(note))] as const)));
      this.voices[1].instrument = new SampledInstrument(this.ctx, [{ velocity: 1, level: 1, takes: [notes] }], 1.2, this.keysTone);
      this.keysKind = "piano";
      this.onEvent("Piano samples loaded.");
    } catch (e) {
      console.warn("No piano samples", e);
      this.keysKind = "electric piano (piano samples missing: run npm run dev once with internet)";
      this.onEvent(this.keysKind);
    }
  }

  /** Play drums, bass and riffs from recordings of real instruments, or from the synth. Notes sounding finish as they began. */
  setRecorded(on: boolean) {
    if (on === this.recorded) return;
    this.recorded = on;
    if (this.ready) void this.syncBand();
  }

  /** Until the recordings have loaded, and if they can't be, the synth plays. */
  private async syncBand() {
    if (this.recorded && !this.recordedBand && !this.loadingBand) {
      this.loadingBand = true;
      try {
        this.recordedBand = this.voicesOf(await loadBand(this.ctx));
        this.onEvent("Recorded drums, bass and electric piano loaded.");
      } catch (e) {
        if (!this.ready) return; // the app was closed meanwhile
        console.warn("No recorded instruments", e);
        this.onEvent("The recorded instruments couldn't be loaded, so the synth plays instead.");
      } finally {
        this.loadingBand = false;
      }
    }
    const band = (this.recorded && this.recordedBand) || this.synthBand;
    this.drums.sounds = band.drums;
    this.voices[BASS_CHANNEL].instrument = band.bass;
    this.voices[RHYTHM_BASS_CHANNEL].instrument = band.rhythmBass;
    this.voices[RIFF_CHANNEL].instrument = band.riff;
  }

  private voicesOf(band: Band): typeof this.synthBand {
    return {
      drums: band.drums,
      bass: new Together([band.bass(RECORDED_VOLUME.bass, this.swell), new Instrument(this.ctx, BASS_SWELL, this.swell)]),
      rhythmBass: band.bass(RECORDED_VOLUME.rhythmBass, this.swell),
      riff: band.electricPiano(RECORDED_VOLUME.riff, this.keysTone),
    };
  }

  private get now() {
    return this.ctx.currentTime + HEAD_START;
  }

  private release(v: Voice, time: number) {
    v.held.forEach((instrument, n) => instrument.stop(n, time));
    v.held.clear();
  }

  /** Close the audio context: every voice and effect stops. */
  dispose() {
    this.ready = false;
    if (this.ctx && this.ctx.state !== "closed") void this.ctx.close();
  }

  /** Everything this computer plays, for telling it apart from what the microphone hears. */
  stream(): MediaStream | null {
    if (!this.ready) return null;
    if (!this.tap) this.output.connect((this.tap = this.ctx.createMediaStreamDestination()));
    return this.tap.stream;
  }

  /** From the time stamped on a note to hearing it, as far as the browser knows. */
  get latencyMs(): number {
    return this.ready ? (HEAD_START + (this.ctx.outputLatency || this.ctx.baseLatency)) * 1000 : 0;
  }

  setMuted(m: boolean) {
    if (this.master) glide(this.master.gain, m ? 0 : gainOf(-6), 0.02, this.ctx);
  }

  /**
   * Switch the whole synth off while the DAW makes the sound: release its notes and suspend the
   * audio context, so no voice, reverb or chorus renders on the machine that also runs the DAW.
   */
  async setSuspended(off: boolean) {
    this.suspended = off;
    if (!this.ready) return;
    if (off) {
      Object.values(this.voices).forEach((v) => this.release(v, this.now));
      await this.ctx.suspend();
    } else await this.ctx.resume();
  }

  /** For diagnostics: the audio context's state, or "off" before the start. */
  get state(): string {
    return this.ready ? this.ctx.state : "off";
  }

  /** It can be heard, or it is off on purpose. */
  get ok() {
    return !this.ready || this.suspended || this.ctx.state === "running";
  }

  metronome(accent: boolean) {
    if (!this.ready || this.suspended) return;
    const note = accent ? 72 : 67;
    this.click.start(note, this.now, 1);
    this.click.stop(note, this.now + 0.06);
  }

  /** Web MIDI style: bytes, and an optional performance.now() timestamp. */
  send(bytes: number[], timestamp?: number) {
    if (!this.ready || this.suspended) return;
    const [status, d1 = 0, d2 = 0] = bytes;
    const type = status & 0xf0;
    const ch = status & 0x0f;
    if (ch === 15) return this.control(type, d1, d2);
    const t = this.now + (timestamp ? Math.max(0, (timestamp - performance.now()) / 1000) : 0);
    if (ch === 9) {
      if (type === 0x90 && d2 > 0) this.drums.play(d1, t, d2 / 127);
      return;
    }
    const v = this.voices[ch];
    if (!v) return;
    if (type === 0x90 && d2 > 0) {
      v.held.get(d1)?.stop(d1, t);
      v.instrument.start(d1, t, d2 / 127);
      v.held.set(d1, v.instrument);
    } else if (type === 0x80 || type === 0x90) {
      v.held.get(d1)?.stop(d1, t);
      v.held.delete(d1);
    } else if (type === 0xb0 && (d1 === 123 || d1 === 120)) {
      this.release(v, t);
    }
  }

  private control(type: number, d1: number, d2: number) {
    if (type === 0x90 && d2 > 0) {
      if (d1 >= 36 && d1 <= 43) this.onEvent(`scene ${d1 - 35} (only does something in Logic)`);
      if (d1 === 48) this.onEvent("stop all (in Logic, this stops Live Loops)");
      return;
    }
    if (type !== 0xb0 || d1 < 20 || d1 > 23) return;
    const t = d2 / 127;
    const ride = (param: AudioParam, to: number, seconds: number) => glide(param, to, seconds, this.ctx);
    if (d1 === 20) {
      // Intensity: louder and more open.
      ride(this.swell.gain, gainOf(-16 + t * 16), 0.12);
      ride(this.padFilter.frequency, 500 + t * t * 5000, 0.12);
    } else if (d1 === 21) {
      // Brightness: tone of keys/riff and pad resonance.
      ride(this.keysTone.frequency, 800 + t * t * 9000, 0.12);
      ride(this.padFilter.Q, 0.5 + t * 4, 0.2);
    } else if (d1 === 22) {
      // Space: reverb and delay.
      this.reverb.setWet(0.08 + t * 0.6);
      this.delay.setWet(t * 0.35);
    } else {
      // Movement: speed of the drone filter and pad chorus.
      ride(this.droneDrift.frequency, 0.03 + t * t * 1.5, 0.3);
      ride(this.padChorus.rate, 0.1 + t * 2.5, 0.3);
    }
  }
}
