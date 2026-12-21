# Ableton integration: build plan and MIDI contract

Decision (2026-12-21): **the bandmate's sound comes from Ableton Live.** The drummer owns Live and Bryan does not. The gesture app decides *what* to play. Live decides *how it sounds*. Background and alternatives are in [sound-options.md](sound-options.md).

This doc covers:
1. The **MIDI contract**: the only thing the gesture app and the Live set must agree on.
2. One-time **Windows + Live setup** on the drummer's machine.
3. How to **build the Live set** so it sounds produced.
4. How Bryan **develops without Ableton**.
5. How the main app plugs in.

A working test page that speaks this contract is in [`tools/ableton-bridge/`](../tools/ableton-bridge/).

---

## 1. The MIDI contract

Everything is plain MIDI on **one virtual port named `Bandmate`** (app → Live). Optionally a second port **`Bandmate Clock`** (Live → app) carries Live's MIDI clock, so the app can land chord changes on the bar while Live follows the drummer.

Plain MIDI instead of OSC means **nothing to install inside Live**: no remote script, no Max for Live. The browser app can send it directly with Web MIDI (Chrome/Edge).

| Channel | Role | What the app sends | Live track |
|---|---|---|---|
| 1 | **Pad** | Held chord, smooth voice leading, C3 to E5 range | "Pad" MIDI track: lush pad + reverb |
| 2 | **Keys** | Same chord, one octave up | "Keys" track: piano/EP, optionally an **Arpeggiator** before the instrument so it plays rhythm in time with Live |
| 3 | **Bass** | Chord root, E1 to D#2 range, held | "Bass" track: sub or electric bass |
| 4 | **Drone** | Key root + fifth + octave, held | "Drone" track: evolving texture |
| 5 | **Rhythm bass** | Looping bass pattern (root, fifth, octave of the current chord), 16th-note grid, starts/stops on the bar | "Groove Bass" track: punchy bass |
| 6 | **Riff / arp** | Looping arpeggio of the current chord, an octave above the pad | "Riff" track: pluck, bell or EP |
| 10 | **Percussion** | Looping hand-percussion patterns, General MIDI drum notes (70 shaker, 62/63/64 congas, 39 clap, 54 tambourine) | "Perc" track: Drum Rack (GM layout) |
| 16 | **Control** | Notes 36 to 43 = **launch scenes 1 to 8**; note 48 = **Stop All Clips**; CC 20 to 23 = **macros 1 to 4**: 20 Intensity, 21 Brightness, 22 Space, 23 Movement | MIDI-mapped in Live, no track listens to ch 16 |

Rules:
- Channels 5, 6 and 10 are written by the app's pattern player: today rhythms started by a sign, later also parts written by the AI bandmate (see kazoo-voice-plan.md). Patterns start and stop on the next bar.
- The macro CCs come from the hand: while a chord sign is held, its height and tilt each drive one macro (chosen in the app's Settings). Values latch when the hand drops and move relative to where it reappears.
- Chord changes are **legato**: new notes start before old ones end, and shared tones are held, so pads don't re-attack.
- With a clock connected, chord/drone changes wait for the **next bar** (or beat). Scenes are not delayed by the app, because Live's own **global launch quantization** already lands them on the bar.
- On Stop All / Panic the app sends note-offs for everything it holds, plus **All Notes Off (CC 123)** on every channel.
- Velocity defaults to 90. Instruments should respond to velocity, but sound good at 90.

The code source of truth is `CONTRACT` in [`tools/ableton-bridge/abletonMidi.js`](../tools/ableton-bridge/abletonMidi.js). Change both together.

### Mapping gesture intents to the contract

| Intent (from 07-architecture) | MIDI |
|---|---|
| `SET_CHORD { degree }` | ch 1 + 2 + 3 notes, quantized |
| `NEXT_CHORD` / `PREV_CHORD` | same, app walks its progression |
| `DRONE_ON` / `DRONE_NOTE` / `DRONE_OFF` | ch 4 notes |
| `SET_KEY` / `TRANSPOSE` | no MIDI until the next chord or drone |
| `SET_SCENE { id }` / `START_PATTERN` | ch 16 note 35 + id |
| `STOP_ALL` | ch 16 note 48, plus note-offs |
| `INTENSITY_UP` / `DOWN` | ch 16 CC 20 |
| `RHYTHM_TOGGLE { pattern }` / `RHYTHM_STOP` | ch 5 / 6 / 10 pattern notes, from the next bar |
| Height / tilt of a held chord sign | ch 16 CC 20 to 23 (whichever macros are chosen) |

---

## 2. One-time setup on the drummer's PC (Windows 11)

**a. Make two virtual MIDI ports**
- Preferred: **Windows MIDI Services** (built into Windows 11 in 2026). Open the *Windows MIDI Settings* app and create a loopback pair. Name one `Bandmate` and the other `Bandmate Clock`.
- Fallback: install **loopMIDI** (Tobias Erichsen) and add ports `Bandmate` and `Bandmate Clock`. Some Windows 11 25H2 updates have hidden loopMIDI ports (see sound-options.md). If that happens, use MIDI Services or LoopBe30.

**b. Live → Settings → Link, Tempo & MIDI**
| Port | Track | Sync | Remote |
|---|---|---|---|
| Input: `Bandmate` | **On** | Off | **On** |
| Output: `Bandmate Clock` | Off | **On** | Off |
Every other port: leave as it is.

**c. Audio**: Settings → Audio, choose the audio interface's **ASIO** driver, buffer 128 samples (lower if it stays clean).

**d. Tempo Follower (optional, recommended)**: Settings → Link, Tempo & MIDI → Tempo Follower input = the kick or overhead mic channel. Turn on **Follow** in the control bar. Live's tempo (and the clock it sends us) now tracks the drummer. All Live 12 editions include it.

---

## 3. Building the Live set ("Bandmate.als")

Do this once on the drummer's machine. Live sets can't be generated reliably from code, so these are the steps, about 30 minutes. Save the result as a template.

1. **Tracks.** Create 7 MIDI tracks: Pad, Keys, Bass, Drone, Groove Bass, Riff, Perc.
   - **MIDI From** = `Bandmate`, channel = 1 / 2 / 3 / 4 / 5 / 6 / 10 respectively. Perc gets a Drum Rack with a General MIDI style kit (shaker, congas, clap, tambourine). Never "All Channels", or ch 16 control notes would play notes.
   - **Monitor = In**, so they play without being armed.
2. **Instruments that sound good** (built into Live Standard/Suite, or free):
   - Pad: Wavetable or Drift pad preset, or Spitfire LABS / Analog Dreams (Komplete Start).
   - Keys: Live's Electric/Grand Piano, LABS Soft Piano, or a Pianobook library via Decent Sampler. Optionally add **Arpeggiator** (rate 1/8 or 1/16, synced) for rhythm.
   - Bass: Operator/Drift bass preset, or Vital.
   - Drone: Granulator/Wavetable texture with a slow LFO on the filter.
3. **Make it sound produced**: on a **Group** or the return tracks, add a big reverb (Hybrid Reverb), a delay, and Glue Compressor. Set a high-pass on pads around 150 Hz so they don't fight the kick. Mostly mix pads under the drums.
4. **Backing parts (audio or MIDI clips)**: add tracks for loops (percussion layers, bass grooves, textures). Arrange **scenes as song sections**: 1 Intro, 2 Groove A, 3 Groove B, 4 Breakdown, 5 Build, 6 Outro... Global launch quantization = **1 Bar**. Optional: Follow Actions for variation.
5. **MIDI-map the control channel** (Ctrl+M for MIDI Map mode):
   - Click Scene 1's launch button, then on the bridge test page press **Scene 1** (sends ch 16 note 36). Repeat for scenes 2 to 8.
   - Click **Stop All Clips**, press the page's "Stop all clips" (note 48).
   - Put each instrument in an Instrument Rack and map Macro knobs to CC 20 to 23 using the page's sliders (e.g. Intensity → filter cutoff + reverb send + arp rate on all tracks).
   - Exit MIDI Map mode.
6. **Save as** `Bandmate.als` and set it as the startup template for gigs, or keep it in a project folder.

---

## 4. Developing without Ableton (Bryan's machine)

- **Ableton's free 30-day trial** (Suite) is the most faithful option. Use it for the first real end-to-end test, ideally close to when the drummer will try it.
- **Free stand-in:** run **Surge XT** or **Vital** standalone with MIDI input = `Bandmate`, channel = all. You'll hear chords and drones with good sound. Scene and macro messages are ignored, which is fine.
- **Sanity check only:** pick "Microsoft GS Wavetable Synth" as the output on the test page. It's the cheap sound font, but it proves notes are flowing.
- The test page's **log** shows every message even with no port, so contract logic can be checked anywhere.
- The engine logic is plain JS with no DOM, so it can be unit-tested in Node (see the README in the tool folder).

---

## 5. How the main app plugs in

The architecture doc (07) proposes an `Engine` interface behind the gesture → intent → action layers. `AbletonMidiEngine` in `tools/ableton-bridge/abletonMidi.js` is that MIDI engine, ready to import:

```js
import { AbletonMidiEngine, MidiClock } from "./abletonMidi.js";
const clock = new MidiClock();          // attach(input) to the "Bandmate Clock" port
const engine = new AbletonMidiEngine({ output, clock });
engine.setKey("D", "minor");
engine.setChord(3);                     // iv, lands on the next bar
engine.droneOn();
engine.launchScene(2);
engine.setMacro(0, 100);                // intensity
engine.stopAll();
```

A Tone.js engine can implement the same methods as an offline fallback (Bryan's machine, or no laptop/DAW at a jam).

---

## Open questions for the drummer

1. Which **Live version and edition** (Lite / Intro / Standard / Suite, 11 or 12)? Intro and Lite cap track counts, and Lite lacks some instruments.
2. Which **third-party instruments** does he already use? Those go in the template first.
3. Is there an **audio interface** with a free input for a kick/overhead mic (for Tempo Follower)?
4. What **style** for the first song (key, tempo, vibe)? That decides presets and scenes.
