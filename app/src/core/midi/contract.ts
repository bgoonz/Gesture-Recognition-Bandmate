// The MIDI contract between the app and the DAW (Logic Pro on the drummer's Mac).
// Keep in sync with docs/integrations/logic-integration.md. Plain MIDI on purpose: tracks listen on a
// channel, and scene (Live Loops) triggers and macros are Learned controller assignments.

export const CONTRACT = Object.freeze({
  // 1-based, as DAWs show them. 5, 6 and 10 carry rhythm patterns.
  channels: { pad: 1, keys: 2, bass: 3, drone: 4, rbass: 5, riff: 6, perc: 10, control: 16 },
  sceneNoteBase: 36, // control channel: note 36 = scene 1 ... note 43 = scene 8
  sceneCount: 8,
  stopAllNote: 48, // control channel: Learned to Live Loops "stop all" (or transport Stop)
  macroCCs: [20, 21, 22, 23], // control channel: Learned to Smart Controls
});

export type Role = keyof typeof CONTRACT.channels;

/** Anything that takes MIDI bytes: a Web MIDI output, the browser synth, the log, a fan-out. */
export interface MidiSink {
  send(bytes: number[], timestamp?: number): void;
}

export const NOTE_ON = 0x90;
export const NOTE_OFF = 0x80;
export const CC = 0xb0;
export const ALL_NOTES_OFF = 123;

/** 0-based MIDI channel of a role. */
export const channelOf = (role: Role) => CONTRACT.channels[role] - 1;

export const ROLE_BY_CHANNEL: Record<number, Role> = Object.fromEntries(
  Object.entries(CONTRACT.channels).map(([r, c]) => [c - 1, r as Role]),
);

/** General MIDI drum notes the rhythm patterns use. */
export const DRUMS: Record<number, string> = {
  36: "kick", 37: "rim", 38: "snare", 42: "hi-hat", 45: "low tom", 46: "open hat", 47: "mid tom", 49: "crash", 50: "high tom", 51: "ride", 56: "cowbell",
  39: "clap", 54: "tambourine", 62: "conga slap", 63: "conga hi", 64: "conga lo", 69: "cabasa", 70: "shaker", 82: "shaker",
};
