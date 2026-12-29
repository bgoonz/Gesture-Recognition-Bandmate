# Gesture Recognition Bandmate: docs

A drummer holds up a hand sign (two fingers = the II chord, say) and a computer-vision
"bandmate" starts droning that chord while he keeps playing. He can teach it new signs
and what they mean, and the system should grow over time (drones, notes, chord changes,
rhythms, maybe an AI-directed mode).

The app itself is in [`../app/`](../app/README.md) (`cd app`, `npm install`, `npm run dev`, then http://127.0.0.1:5174/).
To learn to play with it, start with the [**user manual**](user-manual/README.md).

## Where new docs go

| Folder | What belongs there |
|---|---|
| `plans/` | Anything we might build or change next: plans, roadmaps, feature lists. **Every new plan goes here** |
| `research/` | What we learned: options compared, other projects, background reading |
| `architecture/` | How the app is, or should be, built |
| `integrations/` | Working with other music software and hardware |
| `ux/` | Usability reviews and research |
| `guides/` | How we work on this repo |
| `user-manual/` | The drummer's manual. See [MAINTAINING.md](user-manual/MAINTAINING.md) before editing |

Put each doc in one of these folders, not directly in `docs/`, name it in lowercase with hyphens, and add a line for it below.

## Plans

| Doc | What it covers |
|---|---|
| [Feature ideas](plans/feature-ideas.md) | Features from other gesture-music projects, with Bryan's MVP / Later / Skip decisions |
| [All together](plans/all-together.md) | The branch with every new feature in one app: where the branches clashed, how that was settled, and the order for merging them |
| [Motion signs](plans/motion-signs-plan.md) | Letting a sign be a movement as well as a held shape: recognition, training, avoiding false triggers |
| [Sign modifiers](plans/sign-modifiers-plan.md) | Signs that may move, and moves added to a sign to change what it does. Replaces the training part of the motion signs plan |
| [Drum triggers and tempo](plans/drum-triggers-plan.md) | The playing itself as a control: taught hits and MIDI pads, the app's tempo following the drummer, and signs that count only above a line |
| [Kazoo voice plan](plans/kazoo-voice-plan.md) | Voice control: "Kazoo" wake word, local speech-to-text, AI-written patterns sent as MIDI |
| [Kazoo roadmap](plans/kazoo-roadmap.md) | Stages for making Kazoo fully featured and easy to use, with what is built so far |
| [Kazoo control plan](plans/kazoo-control-plan.md) | Kazoo controlling every setting and action from one list of controls: what can be said, what voice may touch, and the stages |
| [Looper and chord editor](plans/looper-chord-editor-plan.md) | "Loop that": repeating what you just played, in layers, and choosing the exact notes of a chord |
| [Partner access](plans/partner-access-plan.md) | How a partner can use Kazoo's AI on Bryan's OpenRouter account: their own capped key now, and when a sign-in server would be worth building |
| [Accounts](plans/accounts-plan.md) | Signing in, signs that follow you between computers, and the AI without a key: what was chosen and why. Built, not turned on |
| [Hosting plan](plans/hosting-plan.md) | Shipping the app: static PWA first, then accounts, an AI proxy, and a desktop app |
| [Hosting with Music Lab](plans/music-lab-hosting-plan.md) | Whether to join this repo with Music Lab: share an address first, keep two repos, and when and how to join them later |

## Architecture

| Doc | What it covers |
|---|---|
| [Performance architecture](architecture/performance-architecture.md) | How the app should be built so nothing lands late, sticks or freezes: vision, audio, MIDI timing, React, testing |
| [The installed app](architecture/desktop-app.md) | Bandmate as a Mac and Windows app: how its MIDI works, what happens to Kazoo, and what is still untested |
| [Voice control architecture](architecture/voice-control-architecture.md) | How Kazoo should turn speech into changes to any control: one catalogue of controls, checked JSON commands, local rules before the AI, and which AI model to test |

The original stack comparison and MVP design is [research 07](research/07-architecture-and-mvp.md).

## Integrations

| Doc | What it covers |
|---|---|
| [Logic integration](integrations/logic-integration.md) | **The DAW plan:** MIDI contract (channels, notes, CCs), Mac/IAC setup, building the Logic template, tempo options |
| [Sound options](integrations/sound-options.md) | Separate deep dive on sound quality: DAW/VST as the "voice", free plugin paths, routing (written before the Logic decision) |

## Usability

| Doc | What it covers |
|---|---|
| [Performance view](ux/performance-view.md) | What Play shows and why, how problems are sorted, and how to try it |
| [Usability review](ux/usability-review.md) | Dec 23 review of the controls and settings: what misbehaves, what to simplify, in what order |
| [Usability research](ux/ux-research.md) | Dec 21 review of the screens, with prioritized recommendations for first run, training, the performance view and error handling |

## Guides

| Doc | What it covers |
|---|---|
| [Merge train](guides/merge-train.md) | How finished branches are merged together, tested once and landed on `main` |
| [Gig ready](guides/gig-ready.md) | Soundcheck, playing without internet, foot switches, and what happens when Logic drops out: how each works and how to try it |

## Research

01 to 08 are the first research pass, written to be read in order. Nothing in them was decided
at the time; later decisions are noted where they apply.

| Doc | What it covers |
|---|---|
| [01 Problem breakdown](research/01-problem-breakdown.md) | The pipeline split into pieces, and the drummer-specific constraints |
| [02 Hand tracking options](research/02-hand-tracking.md) | MediaPipe, OpenPose, MMPose, Leap Motion, depth cameras |
| [03 "Teach it a symbol"](research/03-teachable-gestures.md) | How to let the user train new signs: k-NN, small nets, Model Maker, rule-based, motion gestures |
| [04 Music engine options](research/04-music-engines.md) | Tone.js, Strudel/Tidal, SuperCollider, Sonic Pi, Pure Data, MIDI → DAW/synth, FluidSynth |
| [05 Deterministic vs AI-directed](research/05-deterministic-vs-ai.md) | Rules, generative models (Magenta), LLM-driven live coding, tempo following |
| [06 Similar projects](research/06-similar-projects.md) | AirChords, gesture-synth, gesture.live, CamMIDI, Wekinator, etc. |
| [07 Architecture options and MVP](research/07-architecture-and-mvp.md) | Two candidate stacks, an extensible "gesture → intent → action" design, an MVP scope |
| [08 Open questions](research/08-open-questions.md) | Things to decide together |
| [Kazoo's own hearing](research/kazoo-hearing.md) | Hearing "Kazoo" and turning speech into text on the computer itself: which models, their licences, how well they do, and choosing a microphone |
| [Musical communication in sign](research/asl-music-communication.md) | How Deaf musicians and signing ensembles communicate music (ASL, Soundpainting, Rhythm with Signs, band signals), and what Bandmate can borrow |

Note: `sound-options.md` was written separately and leans harder toward "the app never
makes sound itself, a DAW/VST host does". Docs 04 and 07 suggest starting with an in-browser
Tone.js drone for the MVP and adding MIDI out to a DAW next. Both point to the same end
state (gesture app = brain, real instrument = voice); the open question is whether the
very first version needs the DAW.

### The first research pass in short

- **Hand tracking is close to solved for this use.** MediaPipe Hand Landmarker gives 21 3D
  landmarks per hand in real time on an ordinary webcam, in Python, the browser, and mobile.
  It beat OpenPose and MMPose on speed and accuracy in the comparisons found. Start there.
- **"Teach it a symbol" is easiest on landmarks, not pixels.** Record a few seconds of a
  hand sign, store the normalized landmark vectors, and classify live frames with k-nearest
  neighbours (or a tiny neural net). This trains instantly, needs ~dozens of samples, and
  works offline. Google's own research reports good custom-gesture accuracy from as few as
  ~50 samples per gesture with a landmark-embedding approach.
- **The hard parts are musical and ergonomic, not ML:** a drummer's hands are busy and
  holding sticks, motion blur at strike speed, avoiding false triggers mid-groove, and
  landing chord changes on the beat. Design answers: hold-to-confirm, an "arm" gesture,
  quantize changes to the next beat/bar, and tempo sync.
- **Two good stacks:**
  - **Browser-first** (MediaPipe Tasks for Web + Tone.js, optional Strudel and Web MIDI).
    Zero install for the friend, easy training UI, easy to share.
  - **Python + MIDI** (MediaPipe Python + mido/python-rtmidi → loopMIDI → a DAW or Surge XT).
    Best sound and pro-audio routing, more setup.
- **Decision (2026-12-21): target Logic Pro on the drummer's Mac** (replacing an earlier
  Ableton plan). The app is the brain, Logic is the voice. MVP: a browser app (Chrome/Edge
  on the Mac) for camera, teach mode and the sign → action map, sending **MIDI to Logic**
  over IAC buses. Chords, drones and rhythms are MIDI notes into armed instrument tracks,
  one channel each; Live Loops scenes and Smart Controls are Learned to ch 16 notes/CCs.
  Logic sets the tempo and sends MIDI clock back. Tone.js stays as the no-DAW fallback. See
  [logic-integration.md](integrations/logic-integration.md) and [07](research/07-architecture-and-mvp.md).
- **Prior art exists and is worth reading before building:** AirChords (finger count → MIDI
  chords) and gesture-synth / gesture.live (MediaPipe + Tone.js chords in the browser) are the
  closest. None of them has a "teach a new sign" mode aimed at a drummer, which is the gap.
