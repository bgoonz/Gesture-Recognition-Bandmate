// The chord you hold and the layers of the loop play on the same channels, so the same note can be
// held more than once. It ends when the last of them lets go, and is struck again for each new one.
import { ALL_NOTES_OFF, CC, NOTE_OFF, NOTE_ON, type MidiSink } from "./contract";

export class SharedNotes implements MidiSink {
  private readonly holders = new Map<number, number>();
  /** When each note's last note-off takes effect: it may still be on its way. */
  private readonly endsAt = new Map<number, number>();

  constructor(
    private readonly out: MidiSink,
    private readonly now: () => number = () => performance.now(),
  ) {}

  send(bytes: number[], timestamp?: number) {
    const [status, note, value] = bytes;
    const type = status & 0xf0;
    const key = ((status & 0x0f) << 7) | note;
    if (type === CC && note === ALL_NOTES_OFF) {
      for (const k of [...this.holders.keys()]) if (k >> 7 === (status & 0x0f)) this.holders.delete(k);
      this.endsAt.clear();
      return this.out.send(bytes, timestamp);
    }
    const holders = this.holders.get(key) ?? 0;
    if (type === NOTE_ON && value > 0) {
      // A note-off that is still on its way would cut this one short: start right after it.
      const ends = this.endsAt.get(key) ?? 0;
      const at = ends > (timestamp ?? this.now()) ? ends : timestamp;
      if (holders) this.out.send([NOTE_OFF | (status & 0x0f), note, 0], at);
      this.holders.set(key, holders + 1);
      return this.out.send(bytes, at);
    }
    if (type === NOTE_OFF) {
      if (holders > 1) return void this.holders.set(key, holders - 1);
      this.holders.delete(key);
      this.endsAt.set(key, timestamp ?? this.now());
    }
    this.out.send(bytes, timestamp);
  }
}
