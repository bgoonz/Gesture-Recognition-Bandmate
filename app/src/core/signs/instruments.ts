// What the player plays. Training shows each sign once more with the instrument in hand, because
// holding one changes how the hand looks; with no instrument there is nothing to show.

export const INSTRUMENTS = ["drums", "guitar", "bass", "keys", "other", "none"] as const;
export type Instrument = (typeof INSTRUMENTS)[number];

interface InstrumentWords {
  /** In the Settings menu. */
  label: string;
  /** Ends "Now hold the sign…"; null: training skips the steps that need an instrument. */
  inHand: string | null;
  /** What to do while recording "Just playing". */
  justPlaying: string;
}

export const INSTRUMENT_WORDS: Record<Instrument, InstrumentWords> = {
  drums: { label: "Drums", inHand: "with a stick in your hand", justPlaying: "Drum, rest your hands, reach for the cymbals, hold your sticks." },
  guitar: { label: "Guitar", inHand: "with your guitar in your hands", justPlaying: "Strum, pick, change chords, rest your hands, reach for the tuners." },
  bass: { label: "Bass", inHand: "with your bass in your hands", justPlaying: "Play a line, move along the neck, rest your hands, reach for the tuners." },
  keys: { label: "Keys", inHand: "with your other hand on the keys", justPlaying: "Play chords and runs, rest your hands, turn a page, reach for the controls." },
  other: { label: "Another instrument", inHand: "with your instrument in your hands", justPlaying: "Play, rest your hands, hold your instrument the way you do between songs." },
  none: { label: "No instrument", inHand: null, justPlaying: "Move your hands the way you usually do: rest them, talk with them, scratch your nose." },
};

export const isInstrument = (v: unknown): v is Instrument => INSTRUMENTS.includes(v as Instrument);
