# Sound options: making the bandmate sound like real music

Research notes, December 2026. Goal: when the drummer throws a hand sign, what comes out of the speakers should sound like a produced record, not a General MIDI sound font.

> **Update (2026-12-21):** the project now targets **Logic Pro** on the drummer's Mac. See
> [logic-integration.md](logic-integration.md). The "brain + voice" split below still holds,
> and most of this page (free instruments, the live-coding comparison, similar projects)
> still applies. The Ableton-specific and Windows-routing details are kept for reference.
> On the Mac, MIDI routing uses the built-in IAC Driver, and Logic's own instruments
> (Alchemy, Studio Piano/Bass/Strings, Sample Alchemy) cover most needs for free.

## TL;DR recommendation

**Split the app in two: the gesture app is the *brain*, a real instrument host is the *voice*.**

The gesture code (Python/JS, see the other research docs) should not make sound itself. It should send **MIDI notes** (chords, drones, bass lines) and **OSC/MIDI control messages** (start a groove, change section, open a filter) to a program that already sounds great:

1. **Best overall: Ableton Live** (Intro $99 / Standard / Suite). Pro-quality built-in instruments, hosts any VST3 the drummer already owns, and has two features that matter a lot for playing *with a live drummer*:
   - **Session View clips + scenes** to launch pre-built, nicely produced loops and pads.
   - **Tempo Follower** (in all Live 12 editions) listens to a mic on the kit and makes Live's tempo follow the drummer.
   Live 13 was announced for early 2027; buying Live 12 now includes the matching Live 13 edition.
2. **Cheapest pro-sounding path: REAPER ($60) or the free Carla plugin host + free plugins** (Surge XT, Vital, Spitfire LABS, Decent Sampler + Pianobook, Komplete Start). Sounds excellent; less "performance" tooling than Ableton.
3. **Live-coding languages (Strudel, Tidal, Sonic Pi, SuperCollider)** are great *sequencers*, but their built-in sounds are the weak link. Use them in "MIDI out" mode to drive the same VSTs/DAW, or load VSTs inside SuperCollider via VSTPlugin.

Avoid: the Windows built-in "Microsoft GS Wavetable Synth" (that *is* the cheap sound font), and browser-only Web Audio for the final sound if latency matters.

## Architecture

```
 camera ──> gesture recognizer ──> "musical intent" (chord = Dm9, groove = 2, drone on)
                                        │
                     ┌──────────────────┴───────────────────┐
                     │ MIDI (notes, CC) via virtual port      │ OSC (clip/scene launch, tempo)
                     ▼                                        ▼
         Ableton Live / REAPER / Carla  ── hosts ──>  VST3 instruments + effects (reverb, comp)
                     │
                     ▼
           audio interface (ASIO) ──> PA / headphones, alongside the drums
```

Why this split works:
- Sound quality is entirely the instrument's job. Swapping a cheap pad for a great one is a drag-and-drop in the DAW, not a code change.
- The drummer's friends/producers can design sounds in a tool they know.
- The gesture app stays small and testable; it just emits events.

## Option-by-option

### 1. Ableton Live as the sound engine (recommended)

**How you drive it**
- **MIDI notes** from Python (`mido` + `python-rtmidi`) or Node into a virtual MIDI port that Live listens to. Each gesture → a chord voicing on a "Keys" or "Pad" track.
- **OSC with [AbletonOSC](https://github.com/ideoforms/AbletonOSC)** (a free MIDI Remote Script, listens on UDP 11000). It can fire clips and scenes (`/live/scene/fire`), set tempo, mute tracks, read state. Paper: [NIME 2023](https://nime.org/proc/nime2023_60/). Written for Live 11+; one [issue report](https://github.com/ideoforms/abletonosc/issues/127) says most things work on 12 but some commands didn't, so test the ones we need.
- [pylive](https://pypi.org/project/pylive/0.1.1) is a higher-level Python wrapper over the same idea (clip/scene control, not MIDI notes).

**How to design the set so it sounds like music**
- Build a Session View set where each **scene is a song section** (intro, groove A, groove B, breakdown) with pre-produced bass/pad/keys loops. A "next section" hand sign fires the next scene. Quantization makes it land on the bar.
- Use **Follow Actions** (clip and scene, Live 11+) for variation so loops don't sound robotic, e.g. 80% next variation / 20% repeat. [Sound On Sound](https://www.soundonsound.com/techniques/follow-actions), [MusicTech](https://www.musictech.net/tutorials/ableton-live-scene-follow-actions/), [Lazy Producer recipe](https://mikeksmith.github.io/The_Lazy_Producer/recipe-changing-chords.html).
- For live chords from gestures, put a **Chord/Scale MIDI effect** or an Instrument Rack in front of a good instrument, plus reverb and glue compression on the bus. Most of "sounds produced" comes from the effects chain, not only the instrument.
- **Tempo Follower** (Settings → Tempo & MIDI, source = an audio input, e.g. kick or overhead mic). Ableton notes MIDI drum triggers don't feed it well; a mic works better ([manual](https://www.ableton.com/en/live-manual/12/synchronizing-with-link-tempo-follower-and-midi), [FAQ](https://help.ableton.com/hc/en-us/articles/360019100900), [forum](https://forum.ableton.com/viewtopic.php?p=1807645)). Alternatives: B-Keeper (Max for Live drum tracker, [NIME paper](https://nime.org/proc/nime2007_robertson/)), or BTrack/aubio in our own app then push tempo via OSC.

**Editions** ([compare](https://www.ableton.com/en/live/compare-editions/)): Lite (often bundled free with controllers, 8 tracks), Intro ~$99 (16 tracks, enough for a prototype), Standard (unlimited tracks, much bigger sound library), Suite (adds Max for Live and the full instrument set). Live 13 ($99 / $349 / $749) is [announced for early 2027](https://www.synthtopia.com/content/2026/11/11/ableton-announces-live-13-adding-step-sequencing-ara-2-support-new-sound-design-tools/) with a new drum synth and step sequencer.

| Pros | Cons |
|---|---|
| Studio-grade built-in sounds; hosts any VST3 | Costs money (Intro is cheap) |
| Clip/scene model fits "sign = musical section" perfectly | OSC needs a 3rd-party remote script |
| Tempo Follower for a live drummer | Another app to launch and keep in sync |
| Huge user base, tutorials, Push/Launchpad if wanted | Windows only via virtual MIDI port setup |

### 2. Other hosts: REAPER, Bitwig, Carla

- **REAPER**: $60 personal license, full 60-day trial, native **OSC** and Python/Lua scripting ([reaper.fm](https://www.reaper.fm/purchase.php)). Hosts VST3 with excellent low-latency performance. Weaker at clip/scene launching than Live; better if we generate everything as MIDI from our code.
- **Carla** (free, open source): a plugin host for VST2/VST3/LV2, with **OSC remote control** and a headless mode ([GitHub](https://github.com/falkTX/carla), [kx.studio](https://kx.studio/carla)). Good for "no DAW, just a rack of great plugins our app talks to". Windows support exists but it is most polished on Linux.
- **Bitwig Studio** is similar to Live (clip launcher, strong modulation, open controller API in Java/JS). Worth a look if the user already owns it; not researched in depth here.

### 3. Using the instruments already on the user's machine

If the drummer or Bryan already owns Kontakt libraries, Arturia, Spitfire, Native Instruments, Omnisphere, etc., any of the hosts above can load them as VST3. The gesture app doesn't care which instrument is loaded; it just sends notes on a MIDI channel. This is the best way to get "sounds on the user's hardware" into the bandmate. A good default is one track per role (bass, pad, keys, lead, drone) each mapped to a MIDI channel.

### 4. Great free instruments (to get pro sound for $0)

| Instrument | What it's good for | Notes |
|---|---|---|
| **Spitfire LABS** | Soft piano, strings, ambient pads, textures | Free, very "film/indie" polished sound ([Career in Music list](https://www.careersinmusic.com/?p=44718)) |
| **Native Instruments Komplete Start** | Kontakt Player, Analog Dreams, Ethereal Earth pads, Leap, Guitar Rig 7 Player, Raum reverb | Free bundle via Native Access ([NI](https://www.native-instruments.com/en/products/komplete/bundles/komplete-start/)) |
| **Vital** | Modern wavetable synth; huge leads, basses, pads | Free tier |
| **Surge XT** | Deep hybrid synth, open source (GPLv3), **built-in OSC control** since 1.3 | [GitHub](https://github.com/surge-synthesizer/surge), [CDM](https://cdm.link/free-surge-xt-1-3/) |
| **Decent Sampler + Pianobook** | Hundreds of free community-sampled pianos, keys, oddities | [MusicRadar](https://www.musicradar.com/news/fantastic-free-plugins-pianobook-decent-sampler) |
| **Ivy Audio Piano in 162** | Free sampled grand piano | [BPB piano list](https://bedroomproducersblog.com/free-vst-plugins/piano/) |

More roundups: [Bedroom Producers Blog favorites 2025](https://bedroomproducersblog.com/2025/12/29/favorite-free-plugins-2025/), [free orchestral 2025](https://bedroomproducersblog.com/2025/12/16/free-orchestral-instruments-2025/), [LANDR free VSTs](https://blog.landr.com/free-vst-plugins).

Paid "one purchase that sounds great" upgrades, if budget appears later: Pianoteq (modeled piano, small download, very playable), Arturia/NI synth bundles, Spitfire Originals.

### 5. Live-coding languages: how good can they sound?

| Tool | Built-in sound | How to get pro sound |
|---|---|---|
| **Strudel** (browser) | Web Audio samples (VCSL library + drum machines). Fine for sketches. | `.midi()` output to a virtual port → DAW/VST. Or OSC to SuperDirt / [StrudelDirt](https://github.com/daslyfe/StrudelDirt) for SuperCollider sound ([docs](https://strudel.cc/learn/input-output/)) |
| **TidalCycles** | SuperDirt (SuperCollider) samples and synths | SuperDirt MIDI out to a DAW, or VSTPlugin inside SuperCollider ([Tidal + VSTPlugin thread](https://uzu.lurk.org/t/using-vstplugin-with-tidal/2352?page=3)) |
| **Sonic Pi** | Its own SuperCollider synths, decent but recognizable | `midi_note_on` out to Ableton; set a lower `sched_ahead_time` to keep timing tight ([forum](https://in-thread.sonic-pi.net/t/is-it-possible-to-control-via-sonic-pi-an-instrument-in-ableton/1878)) |
| **SuperCollider** | Can sound fantastic, but you design every sound | [VSTPlugin](https://github.com/Spacechild1/vstplugin) loads VST2/VST3 instruments and effects inside scsynth; use `\vst_midi` for properly scheduled MIDI |

Takeaway: treat these as **pattern/sequencing engines**. Their sound quality ceiling is high only once they drive real instruments (via MIDI or VSTPlugin) or someone invests in sound design.

### 6. Browser-only (Web Audio / Tone.js)

Convenient (no install, same page as the camera) and can sound good with high-quality multisamples and convolution reverb. Downsides: browsers add latency compared with native ASIO, end-to-end latency can't be queried, and Chrome engineers themselves have called latency a weak spot ([W3C workshop](https://w3.org/2021/03/media-production-workshop/talks/hongchan-choi-building-audio-apps.html), [Jeff Kaufman](https://jefftkaufman.substack.com/p/browser-audio-latency)). Good for a demo or fallback mode; not the main engine. Note the browser can still send **Web MIDI** out to Ableton, so a browser gesture app + Ableton sound works.

## Windows routing and latency

**Virtual MIDI between our app and the DAW**
- **Windows MIDI Services** (built into Windows 11, rolling out through 2026) adds multi-client MIDI and **built-in loopback ports**, so apps can talk without third-party drivers ([Windows blog, Feb 2026](https://blogs.windows.com/windowsexperience/2026/02/17/making-music-with-midi-just-got-a-real-boost-in-windows-11/), [known issues](https://devblogs.microsoft.com/windows-music-dev/windows-midi-services-rollout-known-issues-and-workarounds)). Use this first.
- **loopMIDI** was the standard, but several 2025 to 2026 reports say its ports vanish after Windows 11 updates (25H2, the new MIDI service) ([Steinberg forum](https://forums.steinberg.net/t/loop-midi-hidden-in-windows-11-25h2-fix/1024008)). **LoopBe30 2.0** now ships as a Windows MIDI Services transport ([nerds.de](https://www.nerds.de/en/loopbe30.html)).
- Microsoft's own guidance: **jitter matters more than latency** for MIDI timing ([measurements](https://microsoft.github.io/MIDI/kb/usb-midi-device-round-trip-measurements/)).
- Alternative that skips MIDI drivers entirely: send **OSC over UDP** on localhost (AbletonOSC, REAPER, Surge XT, Carla all accept OSC).

**Audio output latency**
- Use a real **audio interface with its own ASIO driver** (Focusrite, MOTU, RME, Audient, etc.). Aim for 64 to 128 sample buffers at 48 kHz (roughly 3 to 6 ms output). This also gives inputs for the Tempo Follower mic.
- No interface: **FlexASIO** (WASAPI-based, generally better than ASIO4ALL; the shared-mode Windows engine bottoms out around 20 ms) ([FlexASIO](https://github.com/dechamps/FlexASIO)), or **ASIO4ALL** (default 512 buffer; smaller can be unstable) ([asio4all](https://asio4all.org/asio-buffer-size/)). Don't install both. [Puget Systems low-latency DAW guide](https://www.pugetsystems.com/support/guides/daw-driver-latency/).
- Make sure nothing is routed to the "Microsoft GS Wavetable Synth" by accident; a Sonic Pi user found notes doubling through it ([forum](https://in-thread.sonic-pi.net/t/sending-a-midi-note-to-ableton-also-plays-the-note-with-the-built-in-sonic-pi-piano-synth/6742)).

**Latency budget note:** camera capture + hand tracking usually adds tens of milliseconds before any MIDI is sent, so audio latency is not the biggest term. That is another reason to **quantize gesture triggers to the next beat/bar** (Live's launch quantization does this for free) rather than playing them instantly: musically it sounds intentional, and it hides the vision latency.

## Similar projects to learn from

- [sancobainer/gesturalmusicinterfaces](https://github.com/sancobainer/gesturalmusicinterfaces): MediaPipe gestures → MIDI triggers/CC → Ableton.
- [RonitSachdev/AirChords](https://github.com/RonitSachdev/AirChords): MediaPipe hand gestures → MIDI chords in real time.
- [mathigatti/gestures2anything](https://www.github.com/mathigatti/gestures2anything): six gestures → MIDI messages, routed to Ableton via loopMIDI.
- [monlim/Handmate-Effects](https://github.com/monlim/Handmate-Effects): hand tracking → effect parameters.
- [schollz/airsynth](https://github.com/schollz/airsynth), [Cycling '74 Gestural MIDI Interfaces](https://cycling74.com/projects/gestural-midi-interfaces).
- AirBending (paid macOS app) does camera-based MIDI control for Ableton, a sign that this product shape exists.

All of these use the same pattern recommended here: vision → MIDI → DAW makes the sound.

## Suggested next steps

1. Install Ableton Live Intro (or the trial) plus Spitfire LABS, Vital and Komplete Start.
2. Build one Live set: 4 scenes (sections), tracks for drone, pad chords, bass, keys; reverb/compression on the bus; launch quantization at 1 bar.
3. Prove the pipe: a 20-line Python script with `mido` sending a chord to a Windows MIDI Services loopback port, and `python-osc` firing a scene through AbletonOSC.
4. Try Tempo Follower with a mic on the kit.
5. Only then wire it to the gesture recognizer.

## Open questions for Bryan / the drummer

- Does either of you already own a DAW (Ableton, FL Studio, Logic is Mac-only, REAPER, Bitwig) or instrument libraries? That decides the host.
- Is there an audio interface at the rehearsal space, and is the drum kit mic'd?
- Target style (ambient drones, hip-hop keys, rock band, jazz chords)? That decides which instruments to load first.
