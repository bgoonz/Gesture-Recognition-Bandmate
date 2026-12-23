# 07 · Architecture options and MVP

> **Decision (2026-12-21): target Logic Pro on the drummer's Mac.** (This replaced an
> earlier Ableton plan the same day.) Logic is the voice and this app is the brain. The
> chosen MVP shape is Stack A's browser front end with a MIDI engine into Logic (the
> "Hybrid" below). See "Logic MVP" further down. The stack comparison is kept for the record.

## Two candidate stacks

### Stack A: Browser-first
```
getUserMedia ─▶ MediaPipe Tasks for Web (HandLandmarker, LIVE_STREAM, GPU)
            ─▶ feature normalize ─▶ k-NN classifier (samples in IndexedDB / JSON export)
            ─▶ GestureGate (smoothing, dwell, cooldown, none/unknown)
            ─▶ ActionMap (sign → intent, user-editable)
            ─▶ Bandmate state (key, chord, mode, tempo) ─▶ Engine interface
                                                             ├─ ToneEngine (MVP)
                                                             ├─ WebMidiEngine (→ loopMIDI → Surge XT / DAW)
                                                             └─ StrudelEngine (patterns, AI-written code)
```
- **Pros:** nothing to install for the friend (open a URL, or a local file); training UI
  and camera preview are natural in a web page; same language for vision, UI and audio;
  Strudel and Tone.js are native here; easy to share and iterate; can be wrapped later as
  a desktop app (Electron/Tauri) or a PWA on an iPad.
- **Cons:** browser audio is less pro than a DAW (mitigated by Web MIDI out); Chrome/Edge
  needed for Web MIDI; audio needs a click to start.
- Suggested tooling: Vite + TypeScript, `@mediapipe/tasks-vision`, `tone`, `tonal`,
  later `@strudel/web`.

### Stack B: Python + MIDI
```
OpenCV capture ─▶ MediaPipe Python (Tasks API) ─▶ classifier (scikit-learn k-NN / MLP)
              ─▶ gate + action map ─▶ mido/python-rtmidi ─▶ loopMIDI ─▶ Surge XT or DAW
                                    └▶ python-osc ─▶ SuperCollider / Sonic Pi / AbletonOSC
```
- **Pros:** best sound via real synths/DAW; scikit-learn and Model Maker on hand; easy
  OSC to SuperCollider/Sonic Pi/Ableton; Ableton Link via `aalink`.
- **Cons:** Python 3.12 max for MediaPipe; Windows needs loopMIDI; more moving parts at a
  gig; building a nice training UI takes more work (Tkinter/Qt/Gradio).

### Hybrid (chosen, with Logic Pro)
Browser front end for vision + training + UI, sending MIDI (Web MIDI) to a DAW for sound.
Stack A grows into this naturally.

## Logic MVP

```
Browser app on the Mac (Chrome/Edge: camera, MediaPipe, teach mode, action map)
   │  Web MIDI out                                   ▲ Web MIDI in: MIDI clock + start/stop
   ▼                                                 │
IAC bus "Bandmate"  ──▶  Logic Pro  ──▶  IAC bus "Bandmate Clock"
   ├─ chord / drone / bass notes → one armed Software Instrument track per channel
   ├─ rhythm patterns (ch 5, 6, 10) → Groove Bass, Riff, Perc tracks
   └─ control notes/CCs (ch 16) → Learned Live Loops scene triggers, stop, Smart Controls
   (exact channels, notes and CCs: see the MIDI contract in logic-integration.md)
Logic sets the tempo and sends MIDI clock back, so chord changes land on the next bar.
```

How each intent maps to Logic:

| Intent | Logic mechanism | Needs |
|--------|-----------------|-------|
| `SET_CHORD`, `DRONE_NOTE`, `DRONE_OFF` | Note on/off into instrument tracks; app times the change to the next bar from Logic's MIDI clock | IAC bus, tracks armed, "Auto demix by channel" |
| `SET_SCENE`, `START_PATTERN` | **Live Loops** scene trigger, Learned to a ch 16 note; Live Loops quantize lands it on the bar | One-time Learn in the template |
| `INTENSITY_UP/DOWN`, height/tilt | CC Learned to Smart Controls / plugin parameters | One-time Learn |
| `STOP_ALL` | All-notes-off + Learned Live Loops stop (or transport Stop) | One-time Learn |
| Tempo | Logic is the master clock and sends MIDI clock to the app. Logic can't follow incoming clock or a mic live; tap-in via the Tempo Interpreter is experimental | Project Settings → Synchronization → MIDI clock out |

Why plain MIDI: nothing to install in Logic, and the browser can reach it directly through
Web MIDI and IAC buses.

**Engine interface.** The app's music side is an `Engine` with methods like
`setChord(notes, when)`, `droneNote(note, when)`, `stopAll()`, `trigger(controlId)`,
`setIntensity(0..1)`, plus a clock source. Two implementations:
- `MidiEngine`: speaks the MIDI contract defined in
  [logic-integration.md](../integrations/logic-integration.md) (the source of truth for channels, note
  and CC numbers). Code: `BandmateMidiEngine` in `tools/midi-bridge/midiEngine.js`.
- `ToneEngine`: in-browser fallback so the app runs without Logic (Bryan's Windows dev
  machine), using its own internal clock.

Ship a **Logic template** setup guide (logic-integration.md) so setup at the kit is "open
the template, open the app, pick the Bandmate IAC bus".

## The extensible core: gesture → intent → action

Keep three layers separate, each defined by data:

1. **Signs** (learned): `{ id, name, samples[], createdAt }`, owned by the classifier.
2. **Intents** (vocabulary of things the bandmate can do), e.g.
   - `SET_CHORD { degree: "II" | "V7" | ... }`
   - `DRONE_NOTE { degree | note }`, `DRONE_ON`, `DRONE_OFF`, `STOP_ALL`
   - `NEXT_CHORD` / `PREV_CHORD` (walk a progression)
   - `SET_KEY { tonic, mode }`, `TRANSPOSE { semitones }`
   - `START_PATTERN { id }`, `STOP_PATTERN`
   - `SET_SCENE { id }`, `INTENSITY_UP` / `DOWN`
   - `TAP_TEMPO`, `ARM`
3. **Bindings** (user-editable): `{ signId → intent + params + options (quantize: "bar") }`,
   saved as a JSON "set list" so different songs can have different maps.

New capability = add an intent + implement it in the engine(s). New sign = teach it. New
sound = a new engine or preset. None of these touch the others.

## MVP scope (proposal)

**In:**
- Browser app with camera preview, landmarks overlay, and current prediction + confidence.
- Teach mode: create/name/delete a sign, record samples, test view.
- k-NN classifier with a "none" class, distance rejection, smoothing, dwell (≈250 ms),
  cooldown.
- Action map UI: bind a sign to `SET_CHORD (I–VII)`, `DRONE_NOTE`, `STOP_ALL`.
- Key selector (tonic + major/minor). Tempo comes from Logic (MIDI clock in), with a
  manual BPM fallback.
- MIDI engine to Logic via Web MIDI + IAC bus: chord/drone notes on a channel,
  changes quantized to the next beat or bar, optional root pedal, all-notes-off on stop.
- A Logic template (per logic-integration.md) with a pad on the Drone track.
- Optional Tone.js preview engine so the app can be tested without Logic.
- Save/load signs + bindings as a JSON file.

**Out (next steps):** Live Loops scene triggering (could slip into the MVP if
easy), rhythm patterns / Strudel (as MIDI into Logic), progressions,
motion gestures (DTW), beat tracking from a mic, AI-written patterns, two-hand signs.

**Success test:** at the actual kit, he can teach 4 signs in under 5 minutes, and during a
groove can switch between I, IV, V and stop with no false triggers over a 5-minute jam.

## Risks to test first (before much code)
1. Does MediaPipe track his hand **while holding a stick**, from where a camera can sit?
   (A 30-minute test with a laptop at the kit answers this.)
2. Lighting at rehearsal/gig spaces.
3. How long he can hold a sign without dropping the groove (sets dwell time).
4. Speaker/monitoring: where the drone comes out so he hears it with the drums.
5. Logic setup on his Mac: Logic version, audio interface latency, multi-channel input
   (armed tracks + auto demix), and whether he wants Logic's tempo or to be followed.
