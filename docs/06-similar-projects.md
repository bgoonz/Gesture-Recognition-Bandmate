# 06 · Similar projects and prior art

I found these through search results and project pages. I didn't clone or run any of them,
so maintenance status and licenses need checking before reuse.

## Closest matches

| Project | What it does | Stack | Relevance |
|---------|--------------|-------|-----------|
| **[AirChords](https://github.com/RonitSachdev/AirChords)** | Finger count 1–5 triggers a configurable chord over MIDI; piano-roll chord editor; saves settings | Python 3.11, MediaPipe, MIDI | Almost exactly the "2 fingers = II chord" idea. Read first. |
| **[gesture-synth](https://deepwiki.com/ericwei97-cloud/gesture-synth)** (Eric Wei) | Left hand picks chord degree by finger count, right hand shapes volume/tone/octave; live demo on Vercel | Browser, MediaPipe, Tone.js / Web Audio | Proves the browser stack for chord pads. |
| **[gesture.live](https://bedroomproducersblog.com/2026/08/13/gesture-live-browser/)** | Inspired by gesture-synth; chord logic on one hand, frees the other hand | Next.js, MediaPipe, Tone.js | One-hand chord control is directly relevant for a drummer. |
| **[CamMIDI](https://justindachille.github.io/blog/cammidi)** | Webcam → MIDI controller for synths | Python, MediaPipe, MIDI | MIDI-out reference. |
| **[Hand Tracking MIDI Instrument](https://imrohit29.github.io/Hand-Tracking-MIDI-Instrument/)** | Hand tracking → MIDI notes, instrument switching | OpenCV, MediaPipe, cvzone, pygame MIDI, Tkinter | Simple Python reference. |
| **[airsynth](https://github.com/schollz/airsynth)** | Hand tracking → SuperCollider synth | Python, MediaPipe, SuperCollider | SuperCollider/OSC reference. |
| **[webcam-theremin](https://github.com/eoinfennessy/webcam-theremin)** | Hand position → Pure Data synth | Python, OpenCV, MediaPipe, Pure Data | Pd/OSC reference. |
| **[Handmate Effects](https://github.com/monlim/Handmate-Effects/blob/main/README.md)** | Hand gestures control audio effects | Browser | Continuous-control ideas. |
| **[hyperspace-jam](https://huggingface.co/spaces/Solshine/hyperspace-jam/blob/main/README.md)** | Browser gesture jam on Hugging Face Spaces | JS (MusicManager.js) | Another browser example. |

## Gesture recognition codebases to borrow from
- **[kinivi/hand-gesture-recognition-mediapipe](https://github.com/kinivi/hand-gesture-recognition-mediapipe)**
  (Apache-2.0): keypoint logging with hotkeys, MLP keypoint classifier, point-history
  classifier for motion gestures. The classic template.
- **[GRLib](https://github.com/mikhail-vlasenko/grlib)**: pip-installable, MediaPipe + k-NN,
  static and dynamic user-defined gestures.
- **[fingerpose](https://www.github.com/andypotato/fingerpose)**: JS rule-based finger curl/direction gestures.
- **ml5.js handPose + neuralNetwork** examples on the p5 editor; Golan Levin's
  [ml5 HandRegressor](https://openprocessing.org/sketch/2432552); the
  [HandTracker train-your-own app](https://dev.to/francistrdev/an-app-where-you-can-train-your-own-hand-pose-model-for-your-project-58ib).
- **[Gesture Recognition Toolkit (GRT)](https://www.media.mit.edu/projects/gesture-recognition-toolkit/overview/)** (Nick Gillian, MIT Media Lab): C++ real-time gesture ML library from the NIME world.

## Research / academic prior art
- **Wekinator** (Fiebrink): the reference design for interactive "teach the instrument"
  ML in music. [thesis](https://www.cs.princeton.edu/techreports/2010/891.pdf),
  [Stanford CCRMA assignment using it](https://ccrma.stanford.edu/~krfranco/470/hw3).
- **NIME 2023 paper** on webcam hand tracking for music: [pdf](https://nime.org/proceedings/2023/nime2023_75.pdf).
- **Stanford CS231N projects** on gesture → music:
  [project 7](https://cs231n.stanford.edu/papers/text_file_840587651-CS231N_Project-7.pdf),
  [final report](https://cs231n.stanford.edu/papers/text_file_841435106-231n%20Final%20Report.pdf).
- **[A Real-Time Gesture-Based Control Framework (arXiv 2504.19460)](https://arxiv.org/html/2504.19460v1)**: gesture-driven audio/performance control.
- **[MidiKey Conductor (Cornell)](https://courses.ece.cornell.edu/ece5990/ECE5725_Spring2024_Projects/03%20Tuesday%20May%2014/13%20Pi%20Conductor/ECE5725_final_website/index.html)**: Raspberry Pi conducting-gesture → MIDI.
- **[Stanford CCRMA 220a gestural synth assignment](https://ccrma.stanford.edu/courses/220a/homework/gestural-synth/)**.

## Drummer-specific
- **[lalelu_drums (Hackaday)](https://hackaday.io/project/194264)**: camera + pose network +
  gesture detection triggering drum sounds; body-gesture control for a percussionist.
- **Commercial hands-free tools drummers use today**: BeatBuddy (foot pedal drum machine),
  LooperEYE (camera-tracked foot "buttons"), Singular Sound pedals, Bluetooth page-turner
  pedals for backing tracks ([Sweetwater article](https://www.sweetwater.com/insync/playing-backing-tracks-foot-control/)).
  Takeaway: the market solution for "control backing music while drumming" is feet. A foot
  pedal as a **confirm/arm** button alongside hand signs could be a strong hybrid.
- **Aerodrums**: camera-based air drumming with reflective markers; shows camera tracking
  around a drummer is workable with the right lighting/markers.

## Commercial gesture-MIDI apps
- MIDI Hand Controller (iOS), Airbending MIDI Controller (iOS): phone-camera → MIDI. An iPad
  on a stand as the "camera + brain" is a possible form factor.

## What none of them do (the opportunity)
- A **teach-a-new-sign** mode tied to a **user-editable action map**.
- Being designed around a **drummer** (one quick hand sign, false-trigger protection,
  beat-quantized changes, tempo awareness).
- A **pluggable engine** spanning drone pad → pattern language → DAW → AI.
