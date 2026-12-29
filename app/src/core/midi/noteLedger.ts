// Keeps account of every note by the time it sounds, not the time it was sent: a note sent ahead
// of a panic still starts after it. Whatever is left sounding when nothing should be is stuck.
import { ALL_NOTES_OFF, CC, NOTE_OFF, NOTE_ON, type MidiSink } from "./contract";

export interface SoundingNote {
  /** 0-based MIDI channel. */
  channel: number;
  note: number;
  /** When it started (ms). */
  since: number;
}

export class NoteLedger implements MidiSink {
  private queue: { at: number; bytes: number[] }[] = [];
  private readonly on = new Map<number, SoundingNote>();
  private count = 0;

  constructor(private readonly now: () => number) {}

  send(bytes: number[], at = this.now()) {
    this.queue.push({ at: Math.max(at, this.now()), bytes });
  }

  /** The notes that sound at time `t`. Time only moves forward. */
  sounding(t = this.now()): SoundingNote[] {
    const due = this.queue.filter((e) => e.at <= t).sort((a, b) => a.at - b.at); // stable: same time, order sent
    this.queue = this.queue.filter((e) => e.at > t);
    due.forEach((e) => this.play(e.bytes, e.at));
    return [...this.on.values()];
  }

  /** Notes started so far. */
  get started() {
    this.sounding();
    return this.count;
  }

  private play([status, note, velocity]: number[], at: number) {
    const type = status & 0xf0;
    const channel = status & 0x0f;
    const key = channel * 128 + note;
    if (type === NOTE_ON && velocity > 0) {
      this.on.set(key, { channel, note, since: at });
      this.count++;
    } else if (type === NOTE_ON || type === NOTE_OFF) this.on.delete(key);
    else if (type === CC && note === ALL_NOTES_OFF) for (const [k, n] of this.on) if (n.channel === channel) this.on.delete(k);
  }
}
