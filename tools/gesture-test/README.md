# Bandmate (first version)

Webcam → hand signs you teach → chords, drones, rhythms and knobs → MIDI. It plays through an in-browser synth, and the same MIDI can drive a DAW (now Logic Pro on the drummer's Mac, through an IAC Driver bus named `Bandmate`; the contract lives in `../ableton-bridge/abletonMidi.js` until it is renamed). The feature list it implements is the "First-version feature set" in [docs/feature-ideas.md](../../docs/feature-ideas.md).

## Run

Serve the `tools` folder (the page imports the MIDI engine from `../ableton-bridge/`), then open it in **Chrome or Edge**:

```powershell
cd tools
python -m http.server 5174 --bind 127.0.0.1
```

Open http://127.0.0.1:5174/gesture-test/ and press **Start camera + sound**. It needs internet the first time (MediaPipe model, Tone.js and piano samples come from CDNs).

## Use

**① Train**
1. **Just playing** (first row): record 30 s of normal drumming and resting. Those shapes then never trigger anything.
2. **+ New sign** → name → what it plays → **Record**, then follow the prompts on the video: hold steady, tilt, raise and lower (chord signs), with a stick (S skips a step, Esc cancels).
3. **+ synonym** records another hand shape for the same sign.

The label on the video shows what is recognized, with the distance and the sign's limit, so you can test before playing.

**② Play**
- Hold a sign briefly: it plays once, with a green check. Either hand works; the other can keep drumming.
- While the playing chord's sign is held, **height** and **tilt** turn two knobs (Settings picks which: Intensity, Brightness, Space, Movement). They latch when you drop your hand and move relative to where it comes back.
- Rhythm signs toggle shaker, congas, bass groove or arpeggio, starting/stopping on the next bar and following the chord.
- Big now/next display, knob meters, and a collapsible cheat sheet of your signs as hand skeletons.
- **Kazoo** (🎤 Talk, or V): say or type "bring in the congas", "go to the four chord", "louder", "make tilt control space", "shorter hold time". Simple commands are handled locally; the rest go to an LLM on OpenRouter (key in Settings) that can only call the app's preset functions.

**Reliability**: if the camera is blocked, missing, busy, unplugged or frozen, or the model can't load, the page says so over the video, fades the music out and keeps reconnecting. If the chosen MIDI port disappears, the browser synth takes over until it's back.

**Settings** (⚙): timing and quantize, BPM, metronome, hold time, strictness, motion limit, knob mapping and sensitivity, sign sets (Main plus optional copies), AI key and model, MIDI port, mute browser sound.

## How it is built

```
camera → MediaPipe GestureRecognizer (21 landmarks per hand)
       → classifier.js  per-hand features (position, size, tilt and handedness removed),
                        nearest-neighbour match, per-sign limits learned from the samples,
                        clear-winner margin, "just playing" class
       → gestures.js    GestureGate (hold, fire once, must leave before re-firing), MotionMeter
       → intents        intents.js (what a sign can do), also called by ai.js (Kazoo's tools)
       → AbletonMidiEngine (../ableton-bridge/abletonMidi.js, the MIDI contract)
         + rhythm.js PatternPlayer (ch 5, 6, 10) + knobs (ch 16 CC 20-23)
       → fan-out output ─ synthOutput.js (Tone.js voices per channel, macros)
                        ├ Web MIDI port ("Bandmate" → the DAW)
                        └ MIDI log
```

| File | What |
|---|---|
| `index.html`, `app.css`, `app.js` | UI and wiring |
| `classifier.js` | Hand features and sign matching (no DOM) |
| `gestures.js` | Gate, motion meter, intent labels (no DOM) |
| `intents.js` | Intent menu and knob names |
| `rhythm.js` | Pattern player (no DOM) |
| `ai.js` | Local command router + OpenRouter tool-calling loop (no DOM) |
| `synthOutput.js` | In-browser synth that plays the MIDI contract |
| `internalClock.js` | Beat clock; same `schedule()` shape as `MidiClock` for the DAW's MIDI clock later |
| `storage.js` | IndexedDB key-value store for sign sets |

Signs and settings live in this browser (IndexedDB and localStorage). **Save to file / Load file** in Train moves a sign set to another machine.
