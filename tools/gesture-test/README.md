# Gesture test: train hand signs, play them, see the MIDI

First end-to-end test of the bandmate: webcam → MediaPipe hand tracking → a sign you taught → an action → MIDI. The MIDI plays through an in-browser synth (no DAW needed) and is listed in a live log. The same bytes can go to Ableton later by picking a MIDI port.

## Run

Serve the `tools` folder (the page imports the MIDI engine from `../ableton-bridge/`), then open it in **Chrome or Edge**:

```powershell
cd tools
python -m http.server 5174 --bind 127.0.0.1
```

Open http://127.0.0.1:5174/gesture-test/ and press **Start camera + sound**. It needs internet the first time (MediaPipe model, Tone.js and piano samples come from CDNs).

## Use

1. **① Train**: *New sign* → name it → choose what it plays (chord I–VII, chord off, drone, stop all, Ableton scene 1–8, or *Nothing*). Press *Record*, wait for the 3-second countdown, then hold the sign for 3 seconds while moving it a little. Teach at least two signs. **+ synonym** (on each sign's row, or *+ Add synonym* in its editor) records another hand shape that means the same thing, e.g. the sign with your other hand or with a stick in it; each shape can be re-recorded, cleared or removed on its own. A *rest* sign (your normal playing hands) bound to *Nothing* cuts false triggers.
2. **② Play**: hold a sign for a moment (the bar under its name fills) and it plays. It fires once; show a different sign to change. Dropping your hand keeps the chord ringing.
3. The **MIDI out** log shows every message (hex + decoded), coloured by channel.

Until you train any signs, Play mode uses built-in finger counting: 1–5 fingers (both hands add up to 7) = chords I–VII, fist = chord off, thumbs up = drone, 🤟 = stop all.

Signs are saved in the browser (localStorage). *Save to file* / *Load file* move them between machines, e.g. to the drummer's laptop.

**More settings**: 7th chords, quantize changes to the next beat or bar (internal clock + metronome for now), hold time, match tolerance, hand height → Intensity CC 20, MIDI out port, mute browser sound.

## How it is built (and how Ableton plugs in)

```
camera → MediaPipe GestureRecognizer (21 landmarks/hand)
       → classifier.js  k-NN on normalized landmarks (taught signs)   | gestures.js finger counting (starter)
       → gestures.js    GestureGate: hold time, fire once, cooldown
       → intent         { type: "SET_CHORD", degree: 3 } ...
       → AbletonMidiEngine (../ableton-bridge/abletonMidi.js, the MIDI contract)
       → fan-out output ─ BrowserSynthOutput (synthOutput.js, Tone.js: pad/keys/bass/drone per channel)
                        ├ Web MIDI port (pick "Bandmate" → Ableton)  
                        └ MIDI log
```

- The in-browser synth is a fake MIDI port: it receives the exact bytes Ableton would, on the contract's channels (1 pad, 2 keys, 3 bass, 4 drone, 16 control). So nothing changes when Ableton arrives: pick the `Bandmate` port under *More settings → MIDI out* and tick *mute browser sound*. Setup on the Live side is in [docs/ableton-integration.md](../../docs/ableton-integration.md).
- `internalClock.js` has the same `schedule(fn, quantize)` shape as `MidiClock`; swapping in Live's MIDI clock later makes chord changes follow Live's tempo.
- `gestures.js` and `classifier.js` have no DOM and run in Node.

Files: `index.html` (UI and wiring), `classifier.js`, `gestures.js`, `synthOutput.js`, `internalClock.js`.
