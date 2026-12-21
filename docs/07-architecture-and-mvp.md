# 07 · Architecture options and MVP

> **Decision (2026-12-21): target Ableton Live.** The drummer owns Ableton, so Ableton is
> the voice and this app is the brain. The chosen MVP shape is Stack A's browser front end
> with a MIDI engine into Ableton (the "Hybrid" below). See "Ableton MVP" further down. The
> stack comparison is kept for the record.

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

### Hybrid (chosen, with Ableton)
Browser front end for vision + training + UI, sending MIDI (Web MIDI) or OSC (via a tiny
bridge) to a DAW/SuperCollider for sound. Stack A grows into this naturally.

## Ableton MVP

```
Browser app (camera, MediaPipe, teach mode, action map)
   │  Web MIDI out (Chrome/Edge)                     ▲ Web MIDI in: MIDI clock + start/stop
   ▼                                                 │
loopMIDI port "Bandmate" (Windows) / IAC Driver (Mac) ── Ableton Live
   ├─ drone/chord notes → a "Drone" instrument track (pad: Wavetable/Drift/Surge XT)
   ├─ root/bass notes → optional bass track
   └─ control notes/CCs → MIDI-mapped scene/clip launch, mute, macro knobs
   (exact channels, notes and CCs: see the MIDI contract in ableton-integration.md)
Ableton Tempo Follower (mic on kit) or Link sets the tempo; Ableton sends MIDI clock back
to the app so chord changes land on the next beat/bar.
```

How each intent maps to Ableton:

| Intent | Ableton mechanism | Needs |
|--------|-------------------|-------|
| `SET_CHORD`, `DRONE_NOTE`, `DRONE_OFF` | Note on/off into the Drone track; app times the change to the next bar using Ableton's MIDI clock | loopMIDI, track armed/monitoring |
| `SET_SCENE`, `START_PATTERN` | Ableton **MIDI Map Mode**: map a note/CC to a scene or clip; Ableton's launch quantization lands it on the bar | One-time mapping in the Live set |
| `INTENSITY_UP/DOWN` | CC mapped to a rack macro (filter, reverb, volume) | MIDI Map Mode |
| `STOP_ALL` | All-notes-off + a mapped "Stop All Clips" | MIDI Map Mode |
| Tempo | Tempo Follower / Link / tap tempo in Ableton; app reads MIDI clock | Ableton sync prefs: send clock to the loopMIDI port |
| Richer control later (read clip names, set tempo, query state) | **AbletonOSC** remote script (OSC ports 11000/11001) | A small Node/Python OSC bridge, since browsers can't send UDP |

Why MIDI first and OSC later: MIDI Map Mode needs no extra install in Ableton and works in
every edition, while AbletonOSC needs a remote script and a bridge process. Ableton Link
also isn't reachable from a browser without a bridge, so reading Ableton's MIDI clock is
the simplest way for the app to know where the bar is.

**Engine interface.** The app's music side is an `Engine` with methods like
`setChord(notes, when)`, `droneNote(note, when)`, `stopAll()`, `trigger(controlId)`,
`setIntensity(0..1)`, plus a clock source. Two implementations:
- `MidiEngine`: speaks the MIDI contract defined in
  [ableton-integration.md](ableton-integration.md) (the source of truth for channels, note
  and CC numbers, and the optional `tools/ableton-bridge/`).
- `ToneEngine`: in-browser fallback so the app runs on a machine without Ableton (Bryan's
  dev machine), using its own internal clock.

Ship a **template Live set** in the repo (Drone track, a few scenes, pre-made MIDI
mappings) so setup at the kit is "open the set, open the app, pick the loopMIDI port".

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
- Key selector (tonic + major/minor). Tempo comes from Ableton (MIDI clock in), with a
  manual BPM fallback.
- MIDI engine to Ableton via Web MIDI + loopMIDI: chord/drone notes on a channel,
  changes quantized to the next beat or bar, optional root pedal, all-notes-off on stop.
- A template Ableton Live set with a pad on the Drone track.
- Optional Tone.js preview engine so the app can be tested without Ableton.
- Save/load signs + bindings as a JSON file.

**Out (next steps):** scene/clip launching via MIDI Map Mode (could slip into the MVP if
easy), AbletonOSC bridge, rhythm patterns / Strudel (as MIDI into Ableton), progressions,
motion gestures (DTW), beat tracking from a mic, AI-written patterns, two-hand signs.

**Success test:** at the actual kit, he can teach 4 signs in under 5 minutes, and during a
groove can switch between I, IV, V and stop with no false triggers over a 5-minute jam.

## Risks to test first (before much code)
1. Does MediaPipe track his hand **while holding a stick**, from where a camera can sit?
   (A 30-minute test with a laptop at the kit answers this.)
2. Lighting at rehearsal/gig spaces.
3. How long he can hold a sign without dropping the groove (sets dwell time).
4. Speaker/monitoring: where the drone comes out so he hears it with the drums.
5. Ableton setup on his machine: which Live edition and version, Windows or Mac, audio
   interface latency, and whether Tempo Follower works with his kit and mic.
