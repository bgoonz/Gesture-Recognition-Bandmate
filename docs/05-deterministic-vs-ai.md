# 05 · Deterministic vs AI-directed

There are two different places "AI" could go, and they're worth keeping apart:

1. **Perception AI** (already assumed): hand tracking + a gesture classifier. This is ML
   either way.
2. **Musical decision AI**: does the bandmate just do exactly what the sign says, or does it
   improvise around it?

## Level 0 · Fully deterministic (MVP)
Sign → command → exact musical result. "II" means play the II chord as a pad until told
otherwise. Predictable, low-latency, easy to rehearse with. **This is what a drummer will
trust on stage, so it's the base layer.**

## Level 1 · Rule-based "musicianship"
Still deterministic, but smarter:
- Voice leading between chords; pedal-tone root.
- Patterns per chord (arpeggio, bass line, Euclidean rhythms) that follow the current chord.
- Scenes: a sign selects a preset ("verse drone", "chorus pad + bass").
- Sequenced progressions: a sign starts "I–V–vi–IV, 2 bars each" and another advances it.
- **Euclidean rhythms** (k hits spread over n steps) are a one-function way to get musical
  rhythms; Strudel has them built in (`"bd(3,8)"`).

## Level 2 · Generative ML models (open)
- **Magenta RealTime** (Google DeepMind, open weights): a live music model you steer with
  text/audio prompts in real time. Generates audio, not MIDI; heavy (GPU), and steering is
  by style/mood more than by exact chord. Interesting as an "ambient bed" engine.
- **Magenta GrooVAE / Drumify** (TF.js and Python): add human feel to drum patterns, or
  generate a drum pattern from a tapped rhythm. Less relevant since he *is* the drummer, but
  the same family (MusicVAE, Improv RNN in `@magenta/music`) can generate melodies/bass
  lines over chords in the browser. The Magenta JS library is older and less maintained;
  check status before relying on it.

## Level 3 · Hosted generative audio
- **Lyria RealTime** (Gemini API, WebSocket): steer genre/instruments/mood plus **key,
  tempo, density, brightness** live. Google's "Infinite Crate" VST puts it in a DAW as an
  evolving backing track. Powerful, but needs internet, has costs/limits, and you can't
  pin exact chord changes the way a drone engine can.

## Level 4 · LLM as "music director" over a pattern language
- An LLM writes/edits **Strudel** code; the engine plays it. Several projects already do
  this: `live-coding-music-mcp` (an MCP server that lets Claude drive Strudel, 27 tools),
  Filopastry (MCP, 46+ tools), takeachangs `strudel-mcp`, Apfelstrudel and param-strudels
  (in-browser agents).
- Fit here: not in the real-time loop (LLM latency is seconds), but great for **preparing
  material** ("make me a dark drone pattern for each chord in D minor"), or for slow,
  bar-level changes ("build intensity over the next 16 bars"). Gestures could select which
  LLM-prepared pattern plays.

## Listening to the drummer: tempo following
To land changes on the beat and keep patterns in time with him:
- **Tap tempo / fixed BPM**: simplest; he counts in.
- **Click from the app**: he plays to the app's tempo (in-ear click).
- **Ableton Link**: share tempo with a DAW or other apps.
- **Live beat tracking from a mic on the kit**: **BeatNet** (causal, real-time, has a
  microphone streaming mode; joint beat/downbeat/tempo), **madmom**, **aubio** (lighter,
  onset/tempo), PLP-based zero-latency trackers (TISMIR 2024). Ambitious but very "bandmate".

## Recommendation
Build Level 0 first, design so Level 1 is a natural next step, and keep the engine
interface open so Level 2–4 can plug in as alternative "brains". Tempo: start with
tap tempo/fixed BPM; add beat tracking as an experiment later.

## Sources
- [Magenta RealTime](https://magenta.tensorflow.org/magenta-realtime), [Live Music Models paper (arXiv 2508.04651)](https://arxiv.org/html/2508.04651v1)
- [Lyria RealTime API](https://magenta.tensorflow.org/lyria-realtime), [Gemini API realtime music generation](https://ai.google.dev/gemini-api/docs/realtime-music-generation), [The Infinite Crate](https://magenta.tensorflow.org/infinite-crate)
- [GrooVAE](https://magenta.tensorflow.org/groovae), [paper (arXiv 1905.06118)](https://ar5iv.labs.arxiv.org/html/1905.06118)
- [live-coding-music-mcp](https://awesome.ecosyste.ms/projects/github.com%2Fwilliamzujkowski%2Flive-coding-music-mcp), [Filopastry](https://glama.ai/mcp/servers/@youwenshao/filopastry/tree/e0c07e8203cbbae29164daa7bd4a28565aa6f4a7), [strudel-mcp](https://lobehub.com/ja/mcp/takeachangs-strudel-mcp), [Apfelstrudel](https://github.com/rcarmo/apfelstrudel), [param-strudels](https://awesome.ecosyste.ms/projects/github.com%2FParamstr%2Fparam-strudels)
- [BeatNet](https://arxiv.org/pdf/2108.03576), [madmom](https://arxiv.org/pdf/1605.07008), [Battenberg: real-time drum analysis thesis](https://www2.eecs.berkeley.edu/Pubs/TechRpts/2012/EECS-2012-250.pdf), [TISMIR 2024 real-time PLP beat tracking](https://doaj.org/article/8c79d46104da48f0afc3974b40904ada)
