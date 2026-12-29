import type { SoundingNote } from "../midi/noteLedger";

/** The pattern channels (bass groove, riff, percussion) play short notes: longer than this is stuck. */
const LONG_NOTE_MS = 30_000;

/** Finds notes that should have ended, by asking twice: a note-off that was sent ahead takes a moment to arrive. */
export class StuckNotes {
  private suspects = new Set<string>();

  /** `held`: the notes the app means to hold, by 0-based channel, for the channels that hold notes until told otherwise. */
  check(sounding: SoundingNote[], held: Record<number, readonly number[]>, now: number): SoundingNote[] {
    const wrong = sounding.filter(({ channel, note, since }) => (held[channel] ? !held[channel].includes(note) : now - since > LONG_NOTE_MS));
    const key = (n: SoundingNote) => `${n.channel}:${n.note}:${n.since}`;
    const stuck = wrong.filter((n) => this.suspects.has(key(n)));
    this.suspects = new Set(wrong.map(key));
    return stuck;
  }
}
