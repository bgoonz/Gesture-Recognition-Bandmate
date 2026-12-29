// Messages about one note must reach the instrument in the order the app means them. Notes are
// sent ahead with the time they should sound, and Web MIDI can't take them back: a note-off sent
// "now" for a note that starts in 100 ms would arrive first, and the note would never end. That
// is how the Stop sign could leave a note ringing. So nothing about a note is timed before the
// last thing said about it.
import { NOTE_OFF, NOTE_ON } from "./contract";

/** The gap between two messages about a note that would otherwise coincide or swap. */
const GAP_MS = 5;

export class NoteOrder {
  private readonly last = new Map<number, number>();

  constructor(private readonly now: () => number) {}

  /** When to send this message: as asked, or just after what is already on its way for the same note. */
  time([status, note]: number[], at?: number): number | undefined {
    const type = status & 0xf0;
    if (type !== NOTE_ON && type !== NOTE_OFF) return at;
    const key = (status & 0x0f) * 128 + note;
    const queued = this.last.get(key) ?? -Infinity;
    const asked = at ?? this.now();
    const sound = queued > this.now() && asked < queued ? queued + GAP_MS : at;
    this.last.set(key, sound ?? asked);
    return sound;
  }
}
