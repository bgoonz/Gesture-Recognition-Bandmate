# Bandmate MIDI bridge test page

A standalone page that speaks the bandmate's MIDI contract to **Logic Pro** on the drummer's Mac. Use it to build and check the Logic project (tracks, Live Loops scenes, Learned controls) before any camera code is involved. Full contract and Logic setup: [docs/logic-integration.md](../../docs/logic-integration.md).

## Run

Web MIDI needs **Chrome or Edge** (Safari has no Web MIDI), and the page must be served over http, not opened as a file. On the Mac (Terminal):

```sh
cd tools/midi-bridge
python3 -m http.server 5173 --bind 127.0.0.1
```

Then open http://127.0.0.1:5173 in Chrome/Edge and allow MIDI access. (`npm start` also works if you prefer Node.) On Windows the same commands work with `python`.

## Use

- **Send to**: the `Bandmate` IAC bus (shows as "IAC Driver Bandmate"; auto-selected if present).
- **Clock from Logic**: the `Bandmate Clock` IAC bus, with Logic sending MIDI clock to it. With a clock, chord changes wait for the next bar/beat. Without one, they play immediately.
- Keys: `1`–`7` chords, `D` drone, `X` chord off, `F1`–`F8` scenes (on a Mac you may need `fn`), `Space` stop all, `Esc` panic.

## Files

- `midiEngine.js`: `BandmateMidiEngine` (intents → MIDI), `MidiClock` (DAW clock → bar/beat quantize) and `CONTRACT`. No DOM, reusable by the main app.
- `theory.js`: key + Roman numeral → chord, smooth voice leading, bass note.
- `index.html`: the test UI.

`tools/ableton-bridge/` only holds re-export shims for code that still imports the old path. Delete it once nothing imports it.
