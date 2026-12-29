# Logic Pro integration: build plan and MIDI contract

Decision (2026-12-21): **the bandmate's sound comes from Logic Pro on the drummer's Mac.** This replaces the earlier Ableton plan. The gesture app decides *what* to play, and Logic decides *how it sounds*. Background and alternatives are in [sound-options.md](sound-options.md).

This doc covers:
1. The **MIDI contract**: the only thing the gesture app and the Logic project must agree on. It is unchanged from the Ableton plan.
2. One-time **macOS + Logic setup** on the drummer's Mac.
3. How to **build the Logic project** so it sounds produced.
4. **Tempo**: what Logic can and can't do with a live drummer.
5. How Bryan **develops on Windows** without Logic.
6. How the main app plugs in.

A working test page that speaks this contract is in [`tools/midi-bridge/`](../../tools/midi-bridge/).

> Logic steps marked **(verify)** come from Apple's guides and forum reports but have not been tried on the drummer's Mac yet. Check them on the first setup session and update this doc.

---

## 1. The MIDI contract

Everything is plain MIDI on **one IAC bus named `Bandmate`** (app → Logic). A second bus, **`Bandmate Clock`** (Logic → app), carries Logic's MIDI clock, so the app can land chord changes on the bar.

Plain MIDI means **nothing to install in Logic**. The browser app sends it directly with Web MIDI (Chrome or Edge on the Mac. Safari has no Web MIDI).

| Channel | Role | What the app sends | Logic track |
|---|---|---|---|
| 1 | **Pad** | Held chord, smooth voice leading, C3 to E5 range | "Pad": Alchemy or Sample Alchemy pad + ChromaVerb |
| 2 | **Keys** | Same chord, one octave up | "Keys": Studio Piano or Vintage Electric Piano, optionally the **Arpeggiator** MIDI FX for rhythm in Logic's tempo |
| 3 | **Bass** | Chord root, E1 to D#2 range, held | "Bass": Studio Bass, or a Retro Synth/Alchemy sub |
| 4 | **Drone** | Key root + fifth + octave, held | "Drone": evolving Alchemy texture |
| 5 | **Rhythm bass** | Looping bass pattern (root, fifth, octave of the current chord), 16th-note grid, starts/stops on the bar | "Groove Bass": punchy bass |
| 6 | **Riff / arp** | Looping arpeggio of the current chord, an octave above the pad | "Riff": pluck, bell or EP |
| 10 | **Percussion** | Drum beats and hand percussion, General MIDI drum notes (36 kick, 38 snare, 37 rim, 42 hi-hat, 46 open hat, 45/47/50 toms, 49 crash, 51 ride, 56 cowbell, 39 clap, 54 tambourine, 70 shaker, 69 cabasa, 62/63/64 congas) | "Perc": Drum Machine Designer or Sampler kit laid out to those GM notes |
| 16 | **Control** | Notes 36 to 43 = **trigger Live Loops scenes 1 to 8**. Note 48 = **stop all**. CC 20 to 23 = **macros 1 to 4**: 20 Intensity, 21 Brightness, 22 Space, 23 Movement | Learned controller assignments in Logic. No track listens to ch 16 |

Rules:
- Channels 5, 6 and 10 are written by the app's pattern player: today these are rhythms started by a sign, and later also parts written by the AI bandmate (see kazoo-voice-plan.md). Patterns start and stop on the next bar.
- The macro CCs come from the hand: while a chord sign is held, its height and tilt each drive one macro (chosen in the app's Settings). Values latch when the hand drops and move relative to where it reappears.
- Chord changes are **legato**: new notes start before old ones end, and shared tones are held, so pads don't re-attack.
- With a clock connected and Logic playing, chord/drone changes wait for the **next bar** (or beat). The app sends them about 150 ms early with a **MIDI timestamp** (Web MIDI plays them at that time), so they land on the downbeat even if the browser is busy. The first clock tick after Start is read as the downbeat (tick 0). When Logic is stopped, or its clock stops arriving for half a second, the app falls back to its own clock and plays waiting changes immediately. The app doesn't delay scene triggers, because Logic's **Live Loops quantize** setting already lands them on the bar.
- On Stop All / Panic the app sends note-offs for everything it holds, plus **All Notes Off (CC 123)** on every channel, and sends it all again 70 ms later, after notes it had already queued with timestamps have played. It also panics when the page is closed or reloaded. If the `Bandmate` port disappears and comes back, the app silences it and starts the current chord and drone again on the next bar.
- Velocity defaults to 90. Instruments should respond to velocity, but sound good at 90.

The code source of truth is `CONTRACT` in [`tools/midi-bridge/midiEngine.js`](../../tools/midi-bridge/midiEngine.js), mirrored by `app/src/core/midi/contract.ts`. Change both together. The timestamps, double panic and port resync above exist only in the app (`app/src/core/midi/engine.ts`, `app/src/core/scheduler/`); the older `midi-bridge` test page sends everything immediately.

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

## 2. One-time setup on the drummer's Mac

**a. Make two IAC buses** (built into macOS, nothing to install)
1. Open **Audio MIDI Setup** (Applications → Utilities) → Window → **Show MIDI Studio**.
2. Double-click **IAC Driver**, tick **Device is online**.
3. Under Ports, rename "Bus 1" to `Bandmate`, then click **+** and add `Bandmate Clock`. Click Apply.
Chrome lists them as "IAC Driver Bandmate" and "IAC Driver Bandmate Clock".

**b. Let several tracks play at once, each on its own channel**
By default Logic plays incoming MIDI only through the **selected** track. To get 7 instruments responding to 7 channels at the same time:
1. File → Project Settings → **Recording** → tick **"Auto demix by channel if multitrack recording"**.
2. On each instrument track, set the **MIDI channel** in the track Inspector (1, 2, 3, 4, 5, 6, 10).
3. **Record-enable (arm) all 7 tracks.** Each armed track then hears only its own channel. Leave them armed. They only record if someone presses Record.
Forum reports say that if tracks aren't armed, input can fall back to "omni" (every track hears everything). **(verify)**

**c. Send Logic's MIDI clock to the app**
File → Project Settings → **Synchronization → MIDI**: turn on **Clock** with destination `Bandmate Clock`, and pick a clock mode that sends **Song Position** at play start (so the app knows bar 1). **(verify)** the exact mode names in his Logic version and that the first clock tick after Start lines up with bar 1 (the app assumes it does). Make sure clock is **not** sent to `Bandmate` (that would loop back into the instruments).

**d. Audio**: Logic → Settings → Audio: choose the audio interface, I/O buffer 64 or 128 samples.

**e. Logic version**: Logic 12 (Jan 2026) and 13 (Nov 2026) both have Live Loops. The plan only uses long-standing features (Live Loops, controller Learn, MIDI clock out, Smart Controls).

---

## 3. Building the Logic project ("Bandmate.logicx")

Do this once on the drummer's Mac, about 30 to 45 minutes. Then save it as a template (File → Save as Template).

1. **Tracks.** Create 7 **Software Instrument** tracks: Pad, Keys, Bass, Drone, Groove Bass, Riff, Perc. Set their MIDI channels and arm them as in 2b. Never leave one on "All", or ch 16 control notes would play sounds.
2. **Instruments that sound good** (all built into Logic, no purchase):
   - Pad and Drone: **Alchemy** (huge pad and texture library) or Sample Alchemy. Slow attack and release so chord changes crossfade.
   - Keys: **Studio Piano**, **Vintage Electric Piano**, or Studio Strings. Optional **Arpeggiator** MIDI FX (synced, 1/8 or 1/16).
   - Bass / Groove Bass: **Studio Bass**, or a Retro Synth / Alchemy bass patch.
   - Riff: Alchemy pluck/bell, or Vintage Electric Piano.
   - Perc: **Drum Machine Designer** or **Sampler** with a kit that has both drums and hand percussion on the General MIDI notes listed for channel 10 above. Logic's GM-style kits mostly match. Re-map any pad that doesn't.
   - Third-party plugins the drummer owns (AU format) work too.
3. **Make it sound produced**: send all tracks to a bus with **ChromaVerb** or **Space Designer**, add **Tape Delay** on a second send, and put a **Compressor** on a summing Track Stack. High-pass pads around 150 Hz so they don't fight the kick. Mix the bandmate *under* the drums.
4. **Live Loops for song sections** (Logic's equivalent of Ableton scenes). Open the **Live Loops grid** and fill cells with loops (Apple Loops, recorded MIDI, the drummer's own parts). Each **scene column is a song section**: 1 Intro, 2 Groove A, 3 Groove B, 4 Breakdown, 5 Build, 6 Outro... Set the grid **quantize** to **1 Bar**, so triggers land on the downbeat.
5. **Learn the control channel** (Logic → Control Surfaces → **Learn Assignment**, or Cmd-L):
   - Click scene 1's **trigger** (the button at the bottom of the scene column), then press **Scene 1** on the bridge test page (sends ch 16 note 36). Repeat for scenes 2 to 8. A 2022 forum report says scene triggers Learn correctly, but individual cells did not. We only need scenes. **(verify)**
   - Learn the Live Loops grid's **stop** control to the page's "Stop all" (note 48). If that can't be Learned, assign note 48 to the transport **Stop** key command instead (Option-K, Learn New Assignment).
   - Macros: Learn CC 20 to 23 (the page's sliders) to **Smart Controls**, or to plugin parameters on the summing stack and sends, e.g. Intensity → filter cutoff + reverb send, Brightness → EQ high shelf, Space → reverb send, Movement → LFO rate or arp rate.
   - Press Cmd-L again to leave Learn mode.
6. **Save as template** "Bandmate" and use it for every jam or gig.

---

## 4. Tempo with a live drummer

Logic has no real-time equivalent of Ableton's Tempo Follower, and it **can't follow an incoming MIDI clock**, only send one. Realistic options, simplest first:

1. **Logic sets the tempo (recommended to start).** Set each song's BPM in the project, start Logic (the first scene trigger can start it), and the drummer plays to the groove, with a click in his headphones if he likes. Logic sends clock → the app quantizes to Logic's bars. Everything stays locked to one clock.
2. **Tap the tempo in.** Logic's **Tempo Interpreter** ("human sync") follows tempo from incoming taps, from the computer keyboard or MIDI notes. A trigger on the kick or a tap sign in the app could feed it. This needs **Advanced** features turned on, and the "smoothing" setting needs testing. Experimental. **(verify)**
3. **Smart Tempo** (Adapt mode) builds a tempo map from a recorded performance. That's useful for recording a jam, not for following live.

If the drummer wants the bandmate to follow *him* closely, the fallback is the app's own clock with tap tempo, or "Follow my tempo", which listens to a mic ([plan](../plans/drum-triggers-plan.md)), with Logic only playing the notes the app sends. In that case, don't use Live Loops scenes, because they would run on Logic's tempo.

---

## 5. Developing on Windows without Logic (Bryan's machine)

Logic only runs on macOS, so the real end-to-end test happens on the drummer's Mac. Meanwhile:
- **Free stand-in:** a Windows virtual MIDI port named `Bandmate` (Windows MIDI Services loopback or loopMIDI, see sound-options.md), with **Surge XT** or **Vital** standalone listening on it. Chords, drones and rhythms sound good. Scene and macro messages are ignored, which is fine.
- **Sanity check only:** "Microsoft GS Wavetable Synth" as the output on the test page proves notes are flowing.
- The app's built-in Tone.js engine covers practice with no DAW at all.
- The test page's **log** shows every message even with no port, so contract logic can be checked anywhere. The engine is plain JS with no DOM, so it can be unit-tested in Node.
- If Bryan ever has Mac access: Logic has a **free 90-day trial** from Apple.

---

## 6. How the main app plugs in

`BandmateMidiEngine` in `tools/midi-bridge/midiEngine.js` is the MIDI engine behind the gesture → intent → action layers:

```js
import { BandmateMidiEngine, MidiClock } from "../midi-bridge/midiEngine.js";
const clock = new MidiClock();          // attach(input) to the "Bandmate Clock" IAC bus
const engine = new BandmateMidiEngine({ output, clock });
engine.setKey("D", "minor");
engine.setChord(3);                     // iv, lands on the next bar
engine.droneOn();
engine.launchScene(2);                  // Live Loops scene 2
engine.setMacro(0, 100);                // intensity
engine.stopAll();
```

The old `tools/ableton-bridge/` re-export shims (`AbletonMidiEngine`) have been removed: import `BandmateMidiEngine` from `tools/midi-bridge/midiEngine.js`.

---

## Open questions for the drummer

1. Which **Logic version** (12 or 13), and which Mac (Apple silicon handles several Alchemy patches easily)?
2. Which **third-party instruments** does he already use? Those go in the template first.
3. Does he want the bandmate to **set the tempo** (Logic's clock), or to **follow him**? See section 4.
4. Is there an **audio interface**, and how does the bandmate reach the PA or his headphones?
5. What **style** for the first song (key, tempo, vibe)? That decides patches and Live Loops.
