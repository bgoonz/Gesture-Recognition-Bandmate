// BandmateMidiEngine: turns intents (chord, drone, scene, stop, macro) into MIDI per the
// contract. Changes are quantized through the clock. No DOM.
import type { Clock, Quantize } from "../clock/clock";
import { bassNote, diatonicChord, voiceLead, type Chord, type Mode } from "../music/theory";
import { ALL_NOTES_OFF, CC, CONTRACT, channelOf, NOTE_OFF, NOTE_ON, type MidiSink, type Role } from "./contract";

type HeldRole = "pad" | "keys" | "bass" | "drone";

export class BandmateMidiEngine {
  output: MidiSink | null;
  clock: Clock | null;
  key: { tonic: string; mode: Mode } = { tonic: "C", mode: "major" };
  sevenths = false;
  quantize: Quantize = "bar";
  velocity = 90;
  held: Record<HeldRole, number[]> = { pad: [], keys: [], bass: [], drone: [] };
  lastVoicing: number[] | null = null;
  currentChord: Chord | null = null;

  constructor({ output = null, clock = null }: { output?: MidiSink | null; clock?: Clock | null } = {}) {
    this.output = output;
    this.clock = clock;
  }

  chordFor(degree: number) {
    return diatonicChord(this.key.tonic, this.key.mode, degree, { sevenths: this.sevenths });
  }

  setKey(tonic: string, mode: Mode) {
    this.key = { tonic, mode };
  }

  private send(bytes: number[]) {
    this.output?.send(bytes);
  }

  private later(fn: () => void) {
    if (this.clock) this.clock.schedule(fn, this.quantize);
    else fn();
  }

  private notesOff(role: HeldRole) {
    const ch = channelOf(role);
    this.held[role].forEach((n) => this.send([NOTE_OFF | ch, n, 0]));
    this.held[role] = [];
  }

  /** Legato: new notes on first, then old ones off; shared notes keep ringing. */
  private swap(role: HeldRole, notes: number[], velocity = this.velocity) {
    const old = this.held[role];
    const ch = channelOf(role);
    const start = notes.filter((n) => !old.includes(n));
    const stop = old.filter((n) => !notes.includes(n));
    start.forEach((n) => this.send([NOTE_ON | ch, n, velocity]));
    stop.forEach((n) => this.send([NOTE_OFF | ch, n, 0]));
    this.held[role] = [...notes.filter((n) => old.includes(n)), ...start];
  }

  /** SET_CHORD: degree 0..6 in the current key, on pad + keys + bass. */
  setChord(degree: number): Chord {
    const chord = this.chordFor(degree);
    this.later(() => {
      const voicing = voiceLead(chord.pitchClasses, this.lastVoicing);
      this.lastVoicing = voicing;
      this.currentChord = chord;
      this.swap("pad", voicing);
      this.swap("keys", voicing.map((n) => n + 12));
      this.swap("bass", [bassNote(chord.rootPc)]);
    });
    return chord;
  }

  /** Release pad, keys and bass; the drone keeps going. */
  chordOff() {
    this.later(() => {
      (["pad", "keys", "bass"] as const).forEach((r) => this.notesOff(r));
      this.currentChord = null;
    });
  }

  /** Root + fifth + octave of the key. */
  droneOn() {
    const base = 36 + this.chordFor(0).rootPc;
    this.later(() => this.swap("drone", [base, base + 7, base + 12], 80));
  }

  droneOff() {
    this.later(() => this.notesOff("drone"));
  }

  /** A Learned Live Loops scene (1-based). Logic's own quantize keeps it in time. */
  launchScene(scene: number) {
    if (scene < 1 || scene > CONTRACT.sceneCount) throw new Error(`scene ${scene} out of range`);
    const ch = channelOf("control");
    const note = CONTRACT.sceneNoteBase + scene - 1;
    this.send([NOTE_ON | ch, note, 127]);
    this.send([NOTE_OFF | ch, note, 0]);
  }

  /** The DAW's stop-all control, then release every held note. */
  stopAll() {
    const ch = channelOf("control");
    this.send([NOTE_ON | ch, CONTRACT.stopAllNote, 127]);
    this.send([NOTE_OFF | ch, CONTRACT.stopAllNote, 0]);
    this.panic();
  }

  /** Macro CC (index 0..3), value 0..127. */
  setMacro(index: number, value: number) {
    const v = Math.max(0, Math.min(127, Math.round(value)));
    this.send([CC | channelOf("control"), CONTRACT.macroCCs[index], v]);
  }

  /** Release everything held, plus All Notes Off on every channel of the contract. */
  panic() {
    (Object.keys(this.held) as HeldRole[]).forEach((r) => this.notesOff(r));
    (Object.keys(CONTRACT.channels) as Role[]).forEach((r) => this.send([CC | channelOf(r), ALL_NOTES_OFF, 0]));
    this.lastVoicing = null;
    this.currentChord = null;
  }
}
