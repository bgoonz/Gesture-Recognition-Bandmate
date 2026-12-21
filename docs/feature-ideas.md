# Feature ideas from open source projects

December 2026. A long list of features that other gesture-music projects have, and whether the bandmate should have them. Bryan decides each one; the **Decision** column is filled in as we go.

Decision values: **MVP** (build in the first version), **Later** (keep on the roadmap), **Skip**, **Already planned** (covered by the Ableton MIDI contract in [ableton-integration.md](ableton-integration.md)).

## Where the ideas came from

| Project | What it is | Source |
|---|---|---|
| AirChords | Finger count 1 to 5 → MIDI chords, with a piano-roll chord editor | [GitHub](https://github.com/RonitSachdev/AirChords) |
| gesture.live | Browser instrument: left hand chords, right hand melody/bass/drums/effects, "sculpt" mode (MediaPipe + Tone.js) | [BPB, Aug 2026](https://bedroomproducersblog.com/2026/08/13/gesture-live-browser/) |
| Wavr | Webcam theremin: 7 synths, 10 scales, glide, two voices, power switch, camera recovery | [GitHub](https://github.com/MarioCruz/Wavr) |
| CamMIDI | Hands *and face* → MIDI CC: finger curl, pinch, hand orientation, mouth open, blink, head pose; calibration | [Blog](https://justindachille.github.io/blog/cammidi) |
| airsynth | Hand x/y and open/closed fist → OSC → SuperCollider | [GitHub](https://github.com/schollz/airsynth) |
| gestures2anything | 6 browser gestures → MIDI → Ableton via loopMIDI | [GitHub](https://www.github.com/mathigatti/gestures2anything) |
| Handmate Effects | Fingerpose gestures → Tone.js effect parameters | [GitHub](https://github.com/monlim/Handmate-Effects) |
| MiMU Gloves / Glover | Imogen Heap's glove system: ML-trained postures (9 per session), direction events, *drum-hit* detection, LED + vibration feedback, MIDI/OSC mapping | [Docs](https://mimugloves.com/documentation/mimu-gloves-overview) |
| Wekinator | Teach-by-example ML for music: classification, regression, dynamic time warping for motion gestures | [Stanford class examples](https://ccrma.stanford.edu/~jchang/470/hw3) |
| Sensory Percussion | Sensors on real drums; each drum zone triggers/controls sounds | [Sunhouse blog](https://sunhou.se/blog/electronic-drumming-without-triggers-pads) |

## Guiding rule

Bryan (Dec 21): **keep the performer's cognitive load as low as possible.** They are playing an instrument at the same time, so prefer features that need nothing extra from them while playing.

## The list

### A. Recognizing signs

| # | Feature | Seen in | Why it matters for a drummer | Decision |
|---|---|---|---|---|
| A1 | **Built-in finger-count signs** (1 to 5 fingers = chord I to V) that work with no training | AirChords | Works on day one before anyone trains anything | **Skip**: no default signs; the user always trains their own |
| A2 | **"Teach a sign" recorder**: hold a sign for a few seconds, name it, assign an action | Glover postures, Wekinator | The core idea of the project | **MVP**, with **synonyms**: several trained signs can map to the same action (e.g. 1 finger *and* a stick sign both = chord I) |
| A3 | **Motion gestures** (a swipe, a circle, a stick point) recognized with dynamic time warping, not just still poses | Wekinator (DTW) | A quick flick may be easier than holding a pose mid-groove | **Later** |
| A4 | **Calibration normalized to hand size and distance** | CamMIDI | Drummer sits at a fixed distance, but different from where training happened | **MVP** |
| A5 | **Stability filter / hold-to-confirm** (sign must be held N frames) | AirChords | Stops false triggers while playing | **MVP**, short hold (default around 150 to 250 ms, adjustable) |
| A6 | **Arm / disarm gesture** (or a foot switch) so signs only count when armed | Wavr power switch, Glover button | Sticks flying past the camera won't change chords | **Skip**: too much thinking for the drummer; see "Ruling out false positives" below |
| A7 | **Two-hand roles**: one hand picks chords, the other shapes sound | gesture.live, Wavr | Drummer can keep one hand on the kit | **Either hand, same meaning** |
| A8 | **Face and head controls**: nod, mouth open, eyebrow raise as triggers | CamMIDI | Hands are busy; the head is free | **Skip**: adds cognitive load while playing |
| A9 | **Stick-hit and drum-audio triggers**: use hits or a specific drum as an input | Glover drum-hit, Sensory Percussion | Lets the kit itself be a controller, e.g. a rimshot = next section | **Later** |

### B. Music

| # | Feature | Seen in | Why it matters | Decision |
|---|---|---|---|---|
| B1 | **Chord editor** (piano roll) per sign, saved with the song | AirChords | Pick exact voicings without code | **Later** |
| B2 | **Continuous controls**: hand height or pinch → filter, intensity, reverb | airsynth, CamMIDI, Handmate | Swells and builds, not just on/off | |
| B3 | **Scale + root lock** for anything continuous (melody/theremin) | Wavr | Can't hit a wrong note | |
| B4 | **Glide / portamento** between notes | Wavr | Smoother drones and bass | |
| B5 | **Melody / lead voice** from hand position | gesture.live, Wavr | A second musical part | |
| B6 | **Spawn a rhythm**: a sign starts a bass/drum/percussion pattern, not just a chord | gesture.live | More "band" than "pad" | **Wanted** (Bryan, Dec 21) |
| B7 | **Sound "sculpt" mode**: one sign switches the other hand into timbre control | gesture.live | Expressive without more signs | |
| B8 | **Looper**: record a phrase and keep it repeating | common in live-looping tools | Build layers solo | |
| B9 | **AI-directed mode**: the bandmate suggests or chooses the next chord/section | project vision (README) | The long-term "bandmate" idea | |
| B11 | **Talk to the AI bandmate**: speak an instruction ("half-time", "go to the bridge", "darker"), an LLM via OpenRouter turns it into calls to preset functions (set_chord, start_rhythm, launch_scene, set_macro...) | Bryan's idea; LLM tool calling | Hands-free control in plain words | **Wanted** (Bryan, Dec 21) |
| B10 | Scenes / song sections, panic, tempo follow, arpeggiator | Ableton set | | **Already planned** |

### C. Feedback and UI

| # | Feature | Seen in | Why it matters | Decision |
|---|---|---|---|---|
| C1 | **Big "now playing / next" display** readable from behind the kit | gesture.live readouts, Wavr readouts | Confirms what the bandmate heard | |
| C2 | **Recognition cue**: screen flash or a click in the in-ear mix when a sign lands | Glover LED + vibration | Know it worked without looking | |
| C3 | **Hand landmark overlay** on the camera view | AirChords, gesture.live | Debugging and training | |
| C4 | **Gesture cheat sheet** with short animations | gesture.live | Remembering signs at a gig | |
| C5 | **Minimal performance layout** that doesn't cover the camera view | gesture.live v1.2 | Stage use | |

### D. Setup and reliability

| # | Feature | Seen in | Why it matters | Decision |
|---|---|---|---|---|
| D1 | **Save / load / export** sign sets and chord maps per song | AirChords (JSON) | Different songs, different signs | |
| D2 | **Setlist**: switch the whole song setup with one sign | MiMU (sessions) | Gigs | |
| D3 | **MIDI and OSC output choice** (device picker, refresh) | AirChords, airsynth, Glover | Swap Ableton for another host | |
| D4 | **Offline built-in synth** fallback (Tone.js) | gesture.live, Wavr | Practice without Ableton | |
| D5 | **Camera error recovery** (permissions, lost camera, model load fail) | Wavr | Doesn't die on stage | |

## Ruling out false positives without extra signs

Bryan's rule (Dec 21): ease of use comes first, so no arm sign or two-step commands. These are the approaches other people use instead. They stack, and none asks anything extra of the drummer at play time.

| # | Approach | Who does it | How it would work here |
|---|---|---|---|
| F1 | **Train a "just drumming" class** | MediaPipe Gesture Recognizer has a built-in `None` class for "hand seen, no gesture"; Taranta et al. 2022 generate near-miss negatives on purpose | During training, record 30 to 60 s of normal playing and resting. The classifier learns those shapes mean "do nothing". Likely the single biggest win. |
| F2 | **Reject anything not close to a trained example** | Nearest-neighbour recognizers with a learned rejection threshold (Taranta et al. 2022) | With k-NN, a frame only counts if it is close to a stored sample *and* clearly closer to one sign than the runner-up. Thresholds are tuned automatically per sign from the training data. |
| F3 | **Only listen in a zone** | Gunslinger (CHI 2014) only senses hands in a small area; medical touchless UIs use "active zones" | Signs count only when the hand is raised above the drums (e.g. above shoulder height or in a box on screen). Drumming happens below it, so most strokes are ignored for free. |
| F4 | **Stillness gate** | Gunslinger ignores hands seen for under 0.2 s and uses a 250 ms minimum posture, cutting false positives to 0.68% of the time | Ignore frames where the hand is moving fast or blurred. Drumming hands move fast; signing hands pause. Pairs with the short hold already chosen. |
| F5 | **Cooldown after a trigger** | Common debounce/hysteresis practice | After a sign fires, the same sign can't fire again until the hand leaves it. Prevents double-triggers. |
| F6 | **Prefer a miss over a wrong chord** | Taranta et al. argue false positives cost more than misses | Set thresholds strict by default. A missed sign is just repeated; a wrong chord is heard by everyone. |

**Decision (Bryan, Dec 21): F1, F2, F4 and F5 go in the first version.** F3 stays an optional setting to try if strokes still trigger chords.

Sources: [MediaPipe Gesture Recognizer](https://developers.google.com/edge/mediapipe/solutions/vision/gesture_recognizer), [Taranta et al. 2022, rejection thresholds for continuous gestures](https://www.cs.ucf.edu/~jjl/pubs/Taranta2022.pdf), [Gunslinger, CHI 2014](https://www.lri.fr/~anab/teaching/evaluation/papers/gunslinger.pdf), [Midas touch survey, Regensburg 2025](https://epub.uni-regensburg.de/78553/1/3743049.3743055.pdf).
