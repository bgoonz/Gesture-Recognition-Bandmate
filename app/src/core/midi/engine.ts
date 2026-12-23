// BandmateMidiEngine: turns intents (chord, drone, scene, stop, macro) into MIDI per the
// contract. Changes are quantized by the scheduler and sent with timestamps. No DOM.
import type { Quantize } from "../clock/clock";
import { PANIC_REPEAT_MS, type Schedule } from "../scheduler/scheduler";
import type { LoopChord } from "../music/progression";
import { bassNote, changeChord, chordScale, diatonicChord, fitScale, namedChord, namedSeventh, voiceLead, type Chord, type ChordChange, type Mode } from "../music/theory";
import { ALL_NOTES_OFF, CC, CONTRACT, channelOf, NOTE_OFF, NOTE_ON, type MidiSink, type Role } from "./contract";

type HeldRole = "pad" | "keys" | "bass" | "drone";

export class BandmateMidiEngine {
  output: MidiSink | null;
  scheduler: Schedule | null;
  key: { tonic: string; mode: Mode } = { tonic: "C", mode: "major" };
  sevenths = false;
  quantize: Quantize = "bar";
  velocity = 90;
  held: Record<HeldRole, number[]> = { pad: [], keys: [], bass: [], drone: [] };
  lastVoicing: number[] | null = null;
  currentChord: Chord | null = null;
  private degree: number | null = null;
  /** How a modifier changed the held chord, if one did. */
  private change: ChordChange | undefined;
  private quality: Mode = "major"; // of the held chord, when it was asked for by name

  /** Scale degree (0..6) of the held chord, or null. */
  get chordDegree() {
    return this.degree;
  }

  /** Semitones from the held chord's root to the nth scale note above it: in the key, or in the named chord's own scale, fitted to a chord a modifier changed. */
  scaleAbove(n: number): number {
    const plain = this.degree === null ? chordScale(this.quality, 0, n) : chordScale(this.key.mode, this.degree, n);
    return this.change && this.currentChord ? fitScale(this.currentChord, n, plain) : plain;
  }

  constructor({ output = null, scheduler = null }: { output?: MidiSink | null; scheduler?: Schedule | null } = {}) {
    this.output = output;
    this.scheduler = scheduler;
  }

  chordFor(degree: number) {
    return diatonicChord(this.key.tonic, this.key.mode, degree, { sevenths: this.sevenths });
  }

  /** The chord on a degree of the key as a modifier changes it. */
  private changedChordFor(degree: number, change?: ChordChange): Chord {
    const plain = this.chordFor(degree);
    return change ? changeChord(plain, change, diatonicChord(this.key.tonic, this.key.mode, degree, { sevenths: true })) : plain;
  }

  /** The chord a step of a loop stands for. */
  loopChord(c: LoopChord): Chord {
    return "degree" in c ? this.chordFor(c.degree) : namedChord(c.root, c.quality, { sevenths: this.sevenths });
  }

  setKey(tonic: string, mode: Mode) {
    this.key = { tonic, mode };
  }

  private send(bytes: number[], at?: number) {
    this.output?.send(bytes, at);
  }

  /** Quantized: fn gets the time to stamp its messages with (none when it runs right away). */
  private later(fn: (at?: number) => void) {
    if (this.scheduler) this.scheduler.schedule(this.quantize, fn);
    else fn();
  }

  /** At a time already worked out, or quantized as usual. */
  private timed(at: number | undefined, fn: (at?: number) => void) {
    if (at !== undefined) fn(at);
    else this.later(fn);
  }

  private notesOff(role: HeldRole, at?: number) {
    const ch = channelOf(role);
    const offs = this.held[role].map((n) => [NOTE_OFF | ch, n, 0]);
    offs.forEach((m) => this.send(m, at));
    this.held[role] = [];
    return offs;
  }

  /** Legato: new notes on first, then old ones off; shared notes keep ringing. */
  private swap(role: HeldRole, notes: number[], velocity: number, at?: number) {
    const old = this.held[role];
    const ch = channelOf(role);
    const start = notes.filter((n) => !old.includes(n));
    const stop = old.filter((n) => !notes.includes(n));
    start.forEach((n) => this.send([NOTE_ON | ch, n, velocity], at));
    stop.forEach((n) => this.send([NOTE_OFF | ch, n, 0], at));
    this.held[role] = [...notes.filter((n) => old.includes(n)), ...start];
  }

  /** SET_CHORD: degree 0..6 in the current key, on pad + keys + bass. */
  setChord(degree: number, change?: ChordChange): Chord {
    const chord = this.changedChordFor(degree, change);
    this.later((at) => this.soundChord(degree, chord, at, change));
    return chord;
  }

  /** A chord by name, whatever the key (PLAY_CHORD). */
  setNamedChord(rootPc: number, quality: Mode, change?: ChordChange): Chord {
    const plain = namedChord(rootPc, quality, { sevenths: this.sevenths });
    const chord = change ? changeChord(plain, change, namedSeventh(rootPc, quality)) : plain;
    this.later((at) => {
      this.quality = quality;
      this.soundChord(null, chord, at, change);
    });
    return chord;
  }

  /** A chord (or null: chords off) that is already timed, from a progression. */
  playChordAt(c: LoopChord | null, at: number) {
    if (c === null) return this.releaseChord(at);
    if ("quality" in c) this.quality = c.quality;
    this.soundChord("degree" in c ? c.degree : null, this.loopChord(c), at);
  }

  private soundChord(degree: number | null, chord: Chord, at?: number, change?: ChordChange) {
    const voicing = voiceLead(chord.pitchClasses, this.lastVoicing);
    this.lastVoicing = voicing;
    this.currentChord = chord;
    this.degree = degree;
    this.change = change;
    this.swap("pad", voicing, this.velocity, at);
    this.swap("keys", voicing.map((n) => n + 12), this.velocity, at);
    this.swap("bass", [bassNote(chord.rootPc)], this.velocity, at);
  }

  /** Release pad, keys and bass; the drone keeps going. */
  chordOff() {
    this.later((at) => this.releaseChord(at));
  }

  private releaseChord(at?: number) {
    (["pad", "keys", "bass"] as const).forEach((r) => this.notesOff(r, at));
    this.currentChord = null;
    this.degree = null;
  }

  /** Root + fifth + octave of the key. */
  droneOn(at?: number) {
    const base = 36 + this.chordFor(0).rootPc;
    this.timed(at, (t) => this.swap("drone", [base, base + 7, base + 12], 80, t));
  }

  /** One note and its octave, low (DRONE_NOTE). */
  droneNote(pc: number) {
    const base = 36 + (((pc % 12) + 12) % 12);
    this.later((at) => this.swap("drone", [base, base + 12], 80, at));
  }

  droneOff(at?: number) {
    this.timed(at, (t) => this.notesOff("drone", t));
  }

  /** A Learned Live Loops scene (1-based). Logic's own quantize keeps it in time. */
  launchScene(scene: number) {
    if (scene < 1 || scene > CONTRACT.sceneCount) throw new Error(`scene ${scene} out of range`);
    const ch = channelOf("control");
    const note = CONTRACT.sceneNoteBase + scene - 1;
    this.send([NOTE_ON | ch, note, 127]);
    this.send([NOTE_OFF | ch, note, 0]);
  }

  /** Release the chord and the drone right away (the Stop sign): no DAW stop, no panic. */
  stopNow() {
    this.releaseChord();
    this.notesOff("drone");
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

  /**
   * Release everything held, plus All Notes Off on every channel of the contract. Notes already
   * queued with a future timestamp (rhythm patterns) would still play after this and hang, so it
   * is sent again once that queue has drained.
   */
  panic() {
    const offs = (Object.keys(this.held) as HeldRole[]).flatMap((r) => this.notesOff(r));
    this.allNotesOff();
    this.lastVoicing = null;
    this.currentChord = null;
    this.degree = null;
    this.scheduler?.after(PANIC_REPEAT_MS, () => {
      offs.forEach((m) => this.send(m));
      this.allNotesOff();
    });
  }

  private allNotesOff() {
    (Object.keys(CONTRACT.channels) as Role[]).forEach((r) => this.send([CC | channelOf(r), ALL_NOTES_OFF, 0]));
  }

  /** The DAW port came back: it holds none of what we think is sounding. Silence it, then start the chord and drone again on the next bar. */
  resync() {
    const { degree, change } = this;
    const drone = this.held.drone.length > 0;
    this.panic();
    if (degree === null && !drone) return;
    this.scheduler?.after(PANIC_REPEAT_MS + 10, () => {
      if (degree !== null && this.degree === null) this.setChord(degree, change);
      if (drone && !this.held.drone.length) this.droneOn();
    });
  }
}
