// DEPRECATED shim: the MIDI engine moved to ../midi-bridge/midiEngine.js when the target
// DAW changed from Ableton to Logic Pro (2026-12-21). The contract is unchanged.
// Update imports to ../midi-bridge/midiEngine.js (BandmateMidiEngine), then delete this folder.
export { BandmateMidiEngine, BandmateMidiEngine as AbletonMidiEngine, MidiClock, CONTRACT } from "../midi-bridge/midiEngine.js";
