// BandmateMidiEngine: turns intents (chord, drone, scene, stop, macro) into MIDI per the
// contract. Changes are quantized by the scheduler and sent with timestamps. No DOM.
import type { Quantize } from "../clock/clock";
import { PANIC_REPEAT_MS, type Schedule } from "../scheduler/scheduler";
import type { LoopChord } from "../music/progression";
import { bassNote, changeChord, chordScale, diatonicChord, fitScale, namedChord, namedSeventh, voiceLead, type Chord, type ChordChange, type Mode } from "../music/theory";
import { ALL_NOTES_OFF, CC, CONTRACT, channelOf, NOTE_OFF, NOTE_ON, type MidiSink, type Role } from "./contract";

/** A chord as it was asked for, with how a modifier changed it, if one did. */
export type HeldChord = LoopChord & { change?: ChordChange };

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
  private sounding: HeldChord | null = null;
  /** Chords asked for (null: chords off) that wait for their beat or bar, oldest first. */
  private waiting: { chord: HeldChord | null }[] = [];
  private quality: Mode = "major"; // of the held chord, when it was asked for by name

  /** The held chord the way it was asked for, by scale degree or by name, or null. */
  get chord(): HeldChord | null {
    return this.sounding;
  }

  /** The chord once everything that waits for its beat or bar has landed. */
  get nextChord(): HeldChord | null {
    const last = this.waiting.at(-1);
    return last ? last.chord : this.sounding;
  }

  /** Scale degree (0..6) of the held chord; null when nothing is held or it was asked for by name. */
  get chordDegree() {
    return this.sounding && "degree" in this.sounding ? this.sounding.degree : null;
  }

  /** Semitones from the held chord's root to the nth scale note above it: in the key, or in the named chord's own scale, fitted to a chord a modifier changed. */
  scaleAbove(n: number): number {
    const degree = this.chordDegree;
    const plain = degree === null ? chordScale(this.quality, 0, n) : chordScale(this.key.mode, degree, n);
    return this.sounding?.change && this.currentChord ? fitScale(this.currentChord, n, plain) : plain;
  }

  constructor({ output = null, scheduler = null }: { output?: MidiSink | null; scheduler?: Schedule | null } = {}) {
    this.output = output;
    this.scheduler = scheduler;
  }

  chordFor(degree: number) {
    return diatonicChord(this.key.tonic, this.key.mode, degree, { sevenths: this.sevenths });
  }

  /** The chord a step of a loop stands for. */
  loopChord(c: LoopChord): Chord {
    return "degree" in c ? this.chordFor(c.degree) : namedChord(c.root, c.quality, { sevenths: this.sevenths });
  }

  /** The chord as it was asked for, with a modifier's change. */
  private heldChord(c: HeldChord): Chord {
    const plain = this.loopChord(c);
    if (!c.change) return plain;
    const seventh = "degree" in c ? diatonicChord(this.key.tonic, this.key.mode, c.degree, { sevenths: true }) : namedSeventh(c.root, c.quality);
    return changeChord(plain, c.change, seventh);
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

  /** The same for a change of chord, which can be dropped while it waits. */
  private chordLater(chord: HeldChord | null, fn: (at?: number) => void) {
    const ask = { chord };
    this.waiting.push(ask);
    this.later((at) => {
      if (!this.waiting.includes(ask)) return;
      this.waiting = this.waiting.filter((w) => w !== ask);
      fn(at);
    });
  }

  /** Forget the chords that still wait: the one that sounds stays. */
  dropWaitingChords() {
    this.waiting = [];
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
    return this.ask({ degree, ...(change && { change }) });
  }

  /** A chord by name, whatever the key (PLAY_CHORD). */
  setNamedChord(root: number, quality: Mode, change?: ChordChange): Chord {
    return this.ask({ root, quality, ...(change && { change }) });
  }

  private ask(c: HeldChord): Chord {
    const chord = this.heldChord(c);
    this.chordLater(c, (at) => this.soundChord(c, chord, at));
    return chord;
  }

  /** A chord (or null: chords off) that is already timed, from a progression. */
  playChordAt(c: HeldChord | null, at: number) {
    if (c === null) return this.releaseChord(at);
    this.soundChord(c, this.heldChord(c), at);
  }

  private soundChord(asked: HeldChord, chord: Chord, at?: number) {
    if ("quality" in asked) this.quality = asked.quality;
    const voicing = voiceLead(chord.pitchClasses, this.lastVoicing);
    this.lastVoicing = voicing;
    this.currentChord = chord;
    this.sounding = asked;
    this.swap("pad", voicing, this.velocity, at);
    this.swap("keys", voicing.map((n) => n + 12), this.velocity, at);
    this.swap("bass", [bassNote(chord.rootPc)], this.velocity, at);
  }

  /** Release pad, keys and bass; the drone keeps going. */
  chordOff() {
    this.chordLater(null, (at) => this.releaseChord(at));
  }

  private releaseChord(at?: number) {
    (["pad", "keys", "bass"] as const).forEach((r) => this.notesOff(r, at));
    this.currentChord = null;
    this.sounding = null;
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
    this.dropWaitingChords();
    this.releaseChord();
    this.notesOff("drone");
  }

  /** The DAW's stop-all control, then release every held note. */
  stopAll() {
    this.dropWaitingChords();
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
    this.sounding = null;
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
    const { chord } = this;
    const drone = this.held.drone.length > 0;
    this.panic();
    if (!chord && !drone) return;
    this.scheduler?.after(PANIC_REPEAT_MS + 10, () => {
      if (chord && !this.sounding) this.ask(chord);
      if (drone && !this.held.drone.length) this.droneOn();
    });
  }
}
