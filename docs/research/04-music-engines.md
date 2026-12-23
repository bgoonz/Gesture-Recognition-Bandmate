# 04 · Music engine options

What it needs to do, roughly in order of priority:
1. Drone a chord (sustained pad), change chord on command.
2. Drone a single note / root + fifth.
3. Know a key, so "II" means D minor in C major, etc. (Roman-numeral → notes).
4. Change cleanly on the beat (crossfade, quantize).
5. Play rhythms / arpeggios / bass patterns.
6. Be controllable by a program (and possibly an AI) and extendable.

## Option families

### 1. In-browser synthesis: **Tone.js** (MIT)
- High-level Web Audio framework: synths (PolySynth, FMSynth, AMSynth), effects (reverb,
  chorus, filter), samplers, and a **Transport** with sample-accurate scheduling and
  quantization (`"@1m"` = next bar).
- Latency: scheduling latency = `lookAhead + updateInterval`, tunable; `latencyHint:
  "interactive"`. For sustained drones, latency barely matters.
- Pros: zero install, same language as a browser UI, great for pads/drones, used by
  gesture-synth and gesture.live.
- Cons: browser audio is less pro than a DAW; sound design is code; audio must be started
  by a user click.

### 2. Live-coding pattern languages
- **Strudel** (JS port of TidalCycles, AGPL-3.0): runs fully in the browser; embeddable via
  `@strudel/web` (`initStrudel()`, `evaluate('note("c e g").s("sawtooth")')`, `hush()`) or
  the `@strudel/repl` web component (`setCode`, `start`, `stop`, `evaluate`). Patterns
  (mini-notation) are a compact, powerful way to express rhythms, arps and chord
  progressions, and are easy for code (or an LLM) to generate. Can output MIDI and OSC.
- **TidalCycles** (Haskell) → SuperDirt (SuperCollider). Very powerful patterns, heavier
  install (Haskell + SuperCollider).
- **Sonic Pi** (Ruby DSL on SuperCollider): friendliest, educational, accepts OSC/MIDI in,
  has Ableton Link. Desktop app.
- **SuperCollider**: the most flexible synthesis engine; the server (scsynth) is designed
  to be controlled over OSC from any language, including Python. Steeper learning curve.
- **Others**: FoxDot / Renardo (Python on SuperCollider), Sardine (Python), ChucK, Csound
  (good for drones, odd syntax), Pure Data (visual patching; airsynth / webcam-theremin
  use it), Max/MSP (commercial).
- Why they matter here: they're the "programming language that creates music by itself"
  part. A gesture can switch patterns or change a variable (current chord) inside a
  running pattern, so the rhythm keeps going and only the harmony changes.

### 3. MIDI out to a real synth or DAW
- App sends MIDI notes / CCs; the sound comes from:
  - **Surge XT** (free, open source GPL-3, standalone or plugin, great pads, MIDI learn),
    Vital, any VST.
  - A **DAW** (Ableton, Reaper, Bitwig), where pro sounds, effects, and backing tracks live.
  - Hardware synths.
- Python: **mido** + **python-rtmidi**. On **Windows, python-rtmidi cannot create virtual
  ports**; install **loopMIDI** and open its port by name. Browser: **Web MIDI API**
  (Chrome/Edge) can send to loopMIDI ports too.
- Ableton extras: **AbletonOSC** (remote script, OSC on ports 11000/11001, Live 11+) to
  launch clips/scenes; **Ableton Link** (Python: `aalink`) for shared tempo.
- Pros: best sound, musicians already know DAWs, future-proof.
- Cons: more moving parts at a gig (loopMIDI + DAW + app); Windows MIDI setup friction.

### 4. Built-in sample/SoundFont playback
- **FluidSynth** (pyfluidsynth) / TinySoundFont: play a SoundFont pad directly from Python.
  Old reports show ~80–100 ms latency on Windows defaults (tunable); fine for drones.
- Simple but limited sound design; mainly a fallback for a Python-only build.

## Music theory helpers
- **tonal.js** (`@tonaljs/progression`, `@tonaljs/roman-numeral`): turn "II" in C major into
  Dm, and Dm into notes. Also a Python port (`tonal_py`).
- **music21** (Python, MIT): full theory toolkit; heavier.
- Voice-leading for nicer chord changes (keep common tones, move others minimally) is a
  small function to write ourselves.

## Drone design notes
- Pads with slow attack/release so changes crossfade instead of clicking.
- Option to hold the root as a pedal tone while upper voices change.
- "Drone on a note" = root (+ fifth, + octave) with slow filter movement.
- Quantize chord changes to the next beat or bar from the Transport / tempo source.

## Trade-off summary

| Option | Install | Sound quality | Programmability | Rhythms/patterns | AI-friendliness |
|--------|---------|---------------|-----------------|------------------|-----------------|
| Tone.js | None | Good | High (JS) | Manual | Medium |
| Strudel (browser) | None | Good | High | Excellent | High (text patterns) |
| Sonic Pi | Desktop app | Good | Medium (OSC in) | Very good | Medium |
| SuperCollider | Desktop | Excellent | Very high | Good (via Tidal) | Medium |
| MIDI → DAW / Surge XT | loopMIDI + synth/DAW | Excellent | High | Via DAW or our sequencer | Medium |
| FluidSynth | pip + SoundFont | OK | Medium | Manual | Low |

**Update (2026-12-21):** Bryan decided to target **Logic Pro** on the drummer's Mac (an
earlier Ableton decision the same day was dropped). So the MVP engine is option 3 (MIDI →
Logic), and Tone.js becomes the fallback engine for testing without a DAW. See
[logic-integration.md](../integrations/logic-integration.md), [07](07-architecture-and-mvp.md) and
[sound-options.md](../integrations/sound-options.md). The Ableton notes above are kept for reference.

**Original recommendation (before the DAW decision):** Tone.js for the MVP drone engine (simplest path to a good pad that
changes chords on the bar). Put it behind an `Engine` interface so **Web MIDI out** (→ Surge
XT/DAW) and **Strudel** (rhythms, pattern language, AI-generated patterns) can be added as
alternative engines.

## Sources
- [Tone.js](https://github.com/Tonejs/Tone.js), [Tone Context latency docs](https://tonejs.github.io/docs/r12/Context), [web.dev: audio output latency](https://web.dev/articles/audio-output-latency.md.txt)
- [Strudel: using Strudel in your project](https://strudel.cc/technical-manual/project-start), [@strudel/web README](https://cdn.jsdelivr.net/npm/@strudel/web@1.3.0/README.md), [@strudel/repl README](https://cdn.jsdelivr.net/npm/@strudel/repl@1.3.0/README.md)
- [Hackaday: live coding techno with Strudel](https://hackaday.com/2025/10/16/live-coding-techno-with-strudel)
- [awesome-livecoding list](https://github.com/gibbonjoyeux/awesome-livecoding)
- [SuperCollider ecosystem overview](https://bzoennchen.github.io/supercollider-book/chapters/supercollider/ecosystem.html)
- [Comparison of audio synthesis environments](https://en.wikipedia.com/wiki/Comparison_of_audio_synthesis_environments)
- [python-rtmidi](https://pypi.org/project/python-rtmidi), [CMU MIDI examples (Windows virtual port note)](https://courses.ideate.cmu.edu/16-375/f2024/text/code/midi-examples.html), [loopMIDI virtual ports](https://oreilly.com/library/view/hands-on-music-generation/9781838824419/2eb93697-49b5-4671-8283-c393f021e542.xhtml)
- [AbletonOSC](https://github.com/shylabs/AbletonOSC), [aalink (Ableton Link for Python)](https://www.pypi.org/project/aalink), [Ableton Link](https://ableton.github.io/link)
- [Surge XT](https://surge-synthesizer.github.io), [Surge XT manual](https://surge-synthesizer.github.io/manual-xt)
- [pyFluidSynth](https://pypi.org/project/pyFluidSynth/), [FluidSynth Windows latency thread](https://mail.gnu.org/archive/html/fluid-dev/2010-04/msg00004.html)
- [tonal](https://github.com/tonaljs/tonal), [@tonaljs/progression](https://cdn.jsdelivr.net/npm/@tonaljs/progression@4.9.2/README.md)
