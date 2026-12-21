# Ableton bridge test page

A standalone page that speaks the bandmate's MIDI contract to Ableton Live. Use it to build and check the Live set (and its MIDI mappings) before any camera code exists. Full contract and Live setup: [docs/ableton-integration.md](../../docs/ableton-integration.md).

## Run

Web MIDI needs Chrome or Edge, and the page must be served over http (not opened as a file):

```powershell
cd tools/ableton-bridge
python -m http.server 5173 --bind 127.0.0.1
```

Then open http://127.0.0.1:5173 in Chrome/Edge and allow MIDI access. (`npm start` also works if you prefer Node.)

## Use

- **Send to**: the `Bandmate` virtual port (auto-selected if present).
- **Clock from Live**: the `Bandmate Clock` port, with Sync enabled in Live. With a clock, chord changes wait for the next bar/beat; without one they play immediately.
- Keys: `1`–`7` chords, `D` drone, `X` chord off, `F1`–`F8` scenes, `Space` stop all clips, `Esc` panic.

## Files

- `abletonMidi.js`: `AbletonMidiEngine` (intents → MIDI) and `MidiClock` (Live clock → bar/beat quantize). No DOM, reusable by the main app.
- `theory.js`: key + Roman numeral → chord, smooth voice leading, bass note.
- `index.html`: the test UI.
