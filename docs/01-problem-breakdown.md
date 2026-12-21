# 01 · Problem breakdown

## The pipeline

```
 camera ─▶ [1 capture] ─▶ [2 hand tracking] ─▶ [3 gesture classification] ─▶ [4 gesture → intent]
                                                       ▲                              │
                                              [3b teach/train mode]                   ▼
                                                                         [5 musical state / sequencer]
                                                                                      │
                                              [7 tempo source] ──────────────────────▶│
                                                                                      ▼
                                                                         [6 sound engine / output]
```

| Piece | Job | Main options (see later docs) |
|-------|-----|-------------------------------|
| 1. Capture | Get frames from a webcam at a steady rate | Browser `getUserMedia`, OpenCV `VideoCapture` |
| 2. Hand tracking | Turn pixels into hand landmarks (21 points per hand) | MediaPipe Hand Landmarker (default), OpenPose, MMPose, Leap Motion |
| 3. Classification | Turn landmarks into "which sign is this" | Rules (finger counting / fingerpose), k-NN, small MLP, MediaPipe Model Maker, sequence models for moving gestures |
| 3b. Teach mode | Record examples of a new sign, label it, retrain live | Store landmark samples, retrain k-NN instantly |
| 4. Gesture → intent | Debounce, confirm, and map a sign to a musical command (`SET_CHORD II`, `DRONE ON`, `STOP`) | A user-editable mapping table |
| 5. Musical state | Know the key, current chord, what's playing; schedule changes on the beat | Own state machine; Tone.Transport; Strudel patterns |
| 6. Sound | Make the drone / chord / rhythm | Tone.js, Strudel, SuperCollider, MIDI → DAW / Surge XT / FluidSynth |
| 7. Tempo | Know where the beat is so changes land in time | Fixed BPM, tap tempo, Ableton Link, live beat tracking from a mic (BeatNet, aubio) |

Keeping 2, 3, 4, 5 and 6 as separate modules with plain data between them is what makes it
"future trainable": new signs are a change to 3b, new behaviours are a change to 4/5, new
sounds are a change to 6.

## Constraints specific to a drummer

These shape the design more than the choice of library.

1. **His hands are busy and probably holding sticks.** Signs will be quick, one-handed, made
   between hits or during a fill-free bar. Open questions: can he sign while gripping a stick
   (e.g. extend fingers off the stick)? Does MediaPipe still track a hand holding a stick?
   This needs a real test with the actual kit. Fallbacks: signs with the stick laid down, the
   non-dominant hand only, head/body pose, or a foot pedal for "confirm".
2. **Motion blur at strike speed.** Research on fast hand tracking notes blur at the peak of
   fast motions and that short exposure / good lighting help. Signs are held still, so the
   classifier only needs to work on still-ish frames. Lighting and camera placement will
   matter more than model choice.
3. **False positives are worse than misses.** A random hand shape mid-groove must not change
   the chord. Tools: require the sign to be held for N ms (dwell), require a confidence
   threshold, optionally require an "arm" sign first, and add a "none / drumming" class to
   the classifier so normal playing is recognized as "no command".
4. **Changes should land on the beat.** A chord change that happens 300 ms after he lifts his
   hand sounds wrong unless it's quantized to the next beat or bar. That needs a tempo source.
5. **Latency budget.** Tracking is fast (Google cites ~17 ms on a phone CPU). Dwell time
   (deliberately ~200–400 ms) dominates, and quantization hides it musically.
6. **Stage conditions.** Dim or coloured lighting, the kit occluding the hands, a camera
   that gets bumped. Camera placement (in front, slightly above, framing the sign zone) is
   a design decision.

## What "minimum viable" means here

One camera, one hand, a handful of trained signs, a fixed tempo and key, a sustained chord
drone that changes on the next bar. Everything else (rhythm, AI, DAW routing, tempo
following, motion gestures) layers on top. See [07](07-architecture-and-mvp.md).
