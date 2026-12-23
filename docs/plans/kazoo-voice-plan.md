# AI bandmate voice-to-MIDI architecture

Dec 21, 2026 · @Bryan Guner

## Summary

Everything that listens runs on the laptop for free, and the AI is called only when someone says the bandmate’s name and asks for something creative. A typical gig should cost a few cents in AI calls.

- **Always on, local, free:** voice detection and a custom wake word (the bandmate’s name). Nothing else is transcribed and no audio leaves the laptop.
- **After the name, local and free:** a few seconds of speech-to-text, then a simple command router. Stop, louder, quieter, next section, tempo and key changes never touch the AI.
- **Only creative asks go to the AI:** “play a funky bass line in D minor” becomes one short request. The AI returns a small pattern in a music notation, not audio and not code to run.
- **The app turns that pattern into MIDI** on the channels from the MIDI contract (logic-integration.md), landing on the next bar. Logic Pro on the drummer’s Mac (or Surge XT on Bryan’s machine) makes the sound.
- **Stop never waits on the AI or the network:** a spoken stop, a foot switch and an on-screen panic button all cut sound locally in well under half a second.

## Status (Dec 21, 2026)

**Built:** always-on listening for "Kazoo, …" in the app (`app/src/core/ai/wake.ts`, `app/src/services/speech.ts`). It replaced the typed Kazoo box. "Kazoo, stop" fires on the partial transcript, before the sentence ends. A light in the top bar shows listening / "yes?" / off, and a blip plays when the name is heard.

**Trade-off for now:** it uses the browser's own speech recognition, not a local wake word. Chrome and Edge stream the microphone audio to Google or Microsoft the whole time listening is on, and it needs the internet. This was the only option that works today without training a model. openWakeWord can run in the browser (ONNX), but a "Kazoo" model has to be trained first (step 3 of the build plan), and the command after it still needs speech-to-text (Moonshine). Both can replace `listenContinuously` later without touching the rest of the app.

## How it fits together

*Diagram: Only creative asks reach the paid AI; everything else stays on the laptop (voice to MIDI pipeline · one paid step)*

Talkback mic · or room mic fallback\
Wake word · always on, local\
Speech-to-text · Moonshine, local\
Command router · local rules\
AI endpoint · Haiku 5.5, paid\
Check pattern · parse, then cache\
Foot switch · hard stop\
MIDI engine · next bar, ch 5, 6, 10\
Logic Pro · makes the sound\
creative ask\
stop, louder, next section\
Kazoo, stop

The wake word gates everything: until the name is heard, nothing is transcribed or sent anywhere. The stop phrase and the foot switch go straight to the MIDI engine.

## Wake word and the bandmate’s name

A custom wake word model trained on the bandmate’s name is what separates commands from singing and crosstalk. It runs on every audio frame, uses little CPU, and costs nothing.

**Engine: openWakeWord.** It is open source, trains a custom word from synthetic speech, and exports ONNX or TFLite models that run in Python or the browser ([overview](https://dev.to/buguatec/how-to-get-a-wake-word-model-in-2026-3amo), [Colab trainer](https://github.com/alfiedennen/openwakeword-colab-2026), [local trainer](https://community.home-assistant.io/t/tool-openwakeword-train-train-your-own-wake-words-locally-tts-examples-real-mic-negatives-onnx-tflite-export/1026289)). Picovoice Porcupine is easier but is reported to be ending its free tier keys ([Home Assistant thread](https://community.home-assistant.io/t/fyi-picovoice-confirmed-free-tier-accesskeys-will-stop-working-after-june-30-2026/1012744)), so it is a paid fallback.

**The name is Kazoo.** It has hard consonants (k, z) that cut through a loud room and rarely comes up in lyrics or band talk. Two syllables is on the short side for a wake word, so:

- Train “Kazoo” alone first and count false triggers over a loud rehearsal recording.
- If it fires too often, switch the trigger to “Hey Kazoo”. The bandmate is still called Kazoo.
- Avoid songs that say “kazoo”, or mute listening for those songs.

**Keeping singing and side talk out.** Only the drummer gives commands, but it doesn’t matter who says “Kazoo”, so there is no voice check. Stack these, cheapest first:

1. **A talkback mic for the drummer, when there is one.** A headset or close directional mic. Vocal mics are not routed to Kazoo. This does more than any software.
2. **Room audio as the fallback.** With no talkback mic, Kazoo listens to the laptop’s mic or an overhead. It works the same way with a stricter threshold, since the room is louder and singers are closer to it. The app picks the talkback mic automatically when it’s plugged in.
3. **Train with band noise as negatives.** Record a rehearsal and feed it to training as “not Kazoo”. openWakeWord’s trainers support real mic negatives.
4. **Confidence threshold plus a short pause.** Require the name to score high and be followed by speech within about 2 seconds. Each input gets its own threshold.
5. **Earcon.** A short click in the drummer’s in-ear mix when Kazoo hears its name, so the drummer knows it’s listening.
6. **Optional push-to-talk.** A foot switch held while talking skips the wake word, for the loudest songs.

## Stop and panic

Stopping is handled entirely on the laptop and never calls the AI, so it works offline and with no delay beyond speech recognition.

| Trigger | What it does | Why |
| --- | --- | --- |
| Foot switch or a MIDI pad | Hard stop: note-offs plus All Notes Off (CC 123) on every channel, and Stop All Clips (ch 16 note 48) | Fastest and never misheard. The one to trust on stage |
| “*Kazoo*, stop” | Same hard stop | Hands-free. Trained as its own wake phrase, so it fires without waiting for transcription |
| “*Kazoo*, drop out” / “fade out” | Mutes the AI parts at the next bar, or fades over 2 bars | A musical stop, not a panic |
| “*Kazoo*, come back in” | Resumes the last pattern on the next bar | No AI call needed |
| On-screen panic button | Hard stop | Backup |

While an AI request is in flight, a stop also cancels it, so a late reply can’t start playing after you stopped it.

## What the AI returns: a small pattern, in Strudel’s mini-notation

The AI returns a short JSON “pattern spec” whose note lines use Strudel’s mini-notation. The app checks it and turns it into MIDI. The AI never returns code that runs.

Strudel (the browser version of TidalCycles) is the live-coding language that fits best. Its mini-notation is compact, LLMs already write it well, and projects already pair it with LLMs ([apfelstrudel](https://github.com/rcarmo/apfelstrudel), [live-coding MCP server](https://glama.ai/mcp/servers/williamzujkowski/live-coding-music-mcp/schema)). Sonic Pi, SuperCollider and full Strudel programs were ruled out as the AI’s output because running AI-written code live is risky and its timing would fight the DAW’s clock.

Example reply to “*Kazoo*, give me a funky bass line, kind of sparse”:

```json
{
  "part": "bass",
  "bars": 2,
  "notes": "<[d2 ~ ~ d2] [~ f2 ~ a2]> <[d2 ~ c3 ~] [a1 ~ ~ c2]>",
  "velocity": "90 70 85 70",
  "gate": 0.6,
  "say": "sparse funk bass in D minor"
}
```

Why this shape:

- **Small.** About 100 output tokens, so replies are fast and cheap.
- **Safe.** The app parses it with Strudel’s own mini-notation parser and rejects anything that does not parse or is out of range. Nothing is executed.
- **Musical context in, not out.** The app sends the current key, tempo, chord and section with each request, so the AI writes parts that fit the song.
- **Fits the MIDI contract.** `part` maps to a channel. Nothing in Logic changes.

## Pattern library (planned, not yet implemented)

**Status:** agreed as a plan with Bryan on Dec 21, 2026. Not being built yet.

Kazoo keeps a library of phrases that were liked, and tries those before asking the AI. This saves tokens and gives more reliable results, since a library hit is something already heard and approved.

**How a request flows:**

1. **"*Kazoo*, give me a funky bass line"** → the app searches the library **locally and deterministically** (match on the pattern's name and tags against the words of the request, plus the current part, key and tempo). No AI call.
2. **Match found** → it plays the saved pattern on the next bar, transposed to the current key or chord where the pattern allows. This takes milliseconds and costs nothing.
3. **No match** → the request goes to the AI as before, which writes a new pattern.
4. **Don't like the match?** Say the **"from scratch" key phrase** (for example "*Kazoo*, from scratch"). The AI writes a new pattern for the same request, with the rejected match as a "not this" example.
5. **Want something new straight away?** Put the key phrase at the **start of the request** ("*Kazoo*, from scratch, funky bass line"). That skips the library and goes straight to the AI.
6. **"*Kazoo*, keep this"** (or a button in the UI) saves the pattern that's playing to the library, with tags taken from the request and the musical context. Only kept patterns count as favorites.

**Why a local lookup first, not two parallel requests:** a library check needs no AI, so it's effectively instant. Firing an AI request in parallel would pay for a call every time, even when a favorite exists. Running them one after the other costs nothing extra on a hit, and only a miss waits for the AI, which is no slower than today.

**Relation to the pattern cache (guard 3 below):** the cache replays an *identical* request automatically. The library is curated: it holds only patterns someone chose to keep, and it matches *similar* requests by tags.

**Open details for when it's built:** the exact key phrases ("from scratch", "keep this", maybe "forget this"), the matching rule (tag overlap vs a small local text-similarity score), how to choose among several matches (most recently kept, or rotate), and a screen to browse, rename, re-tag and delete favorites.

## AI endpoint and cost controls

With a small, fast model, a two-hour gig with 200 creative requests costs under 10 cents. Cost is kept low mostly by not calling the AI, not by picking a cheap model.

**Speech-to-text runs locally.** Moonshine is built for short live utterances: on a MacBook Pro, its Tiny model transcribes in 18 ms against 277 ms for Whisper Tiny, and runs on Windows, macOS and Linux ([Moonshine vs Whisper](https://moonshine-voice.readthedocs.io/en/latest/moonshine-vs-whisper/)). It only runs for a few seconds after the name is heard.

**Model.** Start with Claude Haiku 5.5 at low effort: fast, cheap, and good at short structured output. Move to Sonnet 5.5 only if the parts it writes aren’t musical enough. Either can go through OpenRouter, as planned in feature idea B11, or straight to the Anthropic API.

Rough cost per request, assuming about 2,000 input tokens (instructions, examples, song state) and 400 output tokens (pattern plus brief thinking), at Anthropic list prices:

| Model | Price per 1M tokens (in / out) | Per request | 200 requests (one gig) |
| --- | --- | --- | --- |
| Claude Haiku 5.5 | $0.10 / $0.50 | about $0.0004 | about $0.08 |
| Claude Sonnet 5.5 | $2 / $10 | about $0.008 | about $1.60 |

**Guards built into the app:**

1. **Local router first.** Stop, louder, quieter, next section, tempo, key, “again” and “come back in” never call the AI.
2. **Only text leaves the laptop**, and only after the name. Audio is never uploaded.
3. **Pattern cache.** Same ask in the same key and tempo replays the saved pattern. Every pattern the AI writes is saved, so a set can be rehearsed once and replayed for free.
4. **Hard caps.** A per-session request limit (for example 300), at most one request every 3 seconds, and a short `max_tokens` cap.
5. **Spend limit on the account.** Set a monthly cap on the API key (OpenRouter and the Anthropic Console both offer one) as the last line of defense.
6. **Prompt caching** for the fixed instructions, once the prompt is long enough to qualify.
7. **Offline mode.** With no network, the AI part is skipped and everything else still works.

## MIDI engine and timing

The AI’s pattern plays through the same `BandmateMidiEngine` the gestures use, so the Logic setup barely changes.

- **New channels for AI parts.** Proposed: ch 5 = AI bass line, ch 6 = AI melody or riff, ch 10 = AI percussion. Each gets one instrument track in the Logic template, like the Pad and Bass tracks.
- **Loops, locked to the bar.** A pattern loops for its `bars` length. New patterns start on the next bar boundary from Logic’s clock (the `Bandmate Clock` IAC bus), so a reply that lands mid-bar waits.
- **Latency budget.** Name to new music is roughly speech-to-text (well under a second) plus the AI reply (about 1 to 2 seconds for a short reply). Starting on the next bar hides most of that, and the earcon tells you it’s coming.
- **The gestures still win.** A chord sign changes the chord, and AI parts follow it by transposing to the current chord where the pattern allows.
- **One owner per channel.** Pad, keys, bass and drone stay with the gestures (ch 1 to 4). The AI only writes ch 5, 6 and 10, so the two never fight.

## Build plan

1. **Stop first.** Foot switch and on-screen panic wired to the hard stop. Test it before anything else can make sound.
2. **Pattern player, no AI.** Hand-write five patterns in the JSON format and play them through the MIDI contract on the next bar. Proves the format and the timing.
3. **Wake word.** Pick three candidate names, train openWakeWord models, and count false triggers over a loud rehearsal recording. Keep the winner.
4. **Local speech-to-text and router.** Moonshine after the name, then the free commands: stop, drop out, come back in, louder, quieter, next section.
5. **AI call.** Creative asks go to Claude Haiku 5.5 with the song state. Add the cache, rate limit, session cap and account spend limit at the same time.
6. **Rehearsal test.** One full rehearsal, logging every trigger, transcript, AI request and cost.
7. **Pattern library (planned, later).** "Keep this", local favorite matching before any AI call, and the "from scratch" key phrase. See [Pattern library](#pattern-library-planned-not-yet-implemented).

## Open questions

- [ ] Run the listening side in Python or the browser? Moonshine documents Python, C++ and native apps but not the browser, so Python next to the gesture app is the safer start.
- [ ] Which AI parts first: bass, melody or percussion?
- [ ] OpenRouter or the Anthropic API directly?
- [ ] Which headset or talkback mic does the drummer already have?
