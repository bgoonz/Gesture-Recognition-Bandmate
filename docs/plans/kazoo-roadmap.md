# Kazoo roadmap: fully featured and easy to use

Dec 21, 2026. Research and build plan. It builds on [kazoo-voice-plan.md](kazoo-voice-plan.md) and item 10 of [ux-research.md](../ux/ux-research.md), and changes two decisions from the voice plan (marked **Changed**).

Dec 23, 2026: the plan for Kazoo controlling every setting and action is in [kazoo-control-plan.md](kazoo-control-plan.md).

Guiding rule, as everywhere in this app: in Play, Kazoo asks nothing of the drummer but one spoken sentence. Everything that takes reading or choosing lives in Train and Settings.

## Status

Built on Dec 21, 2026 and tested with unit tests and simulated speech, not yet with a real voice or hands: stage 1, stage 2, stage 3 (examples sit in the Train panel instead of a separate command sheet), stage 5, and from stage 6 "add my chords", swapping a slot, drop out / come back / fades and builds, and signs by name. From stage 4: the microphone question, holding K to talk, and on-device recognition as an option that is off until "Kazoo, stop" has been timed on real machines.

Not built: stage 7, except three parts:

- The foot switch and MIDI pad for panic and push-to-talk (branch `gig-ready`).
- The rehearsal log (branch `diagnostics`, Dec 29, 2026). It starts with Start and writes down every sign that fired and how close the match was, what Kazoo heard, what it did, and what the AI cost. The last 30 are kept in this browser, under Settings, Rehearsal log. Talk that isn't for Kazoo is only counted, so other people's words are never kept. An AI request that was cancelled has an unknown cost and is counted as such.
- Kazoo's own hearing, off by default, and a choice of microphone (branch `kazoo-hearing`, Dec 29, 2026). How, why and how well: [Kazoo's own hearing](../research/kazoo-hearing.md).

**Dec 24, 2026: layers and sections.** Tested with unit tests and simulated speech, not yet with a real voice or hands. All of it works without the AI key, and "undo" takes each back.

- **Sections:** "save this as the chorus", "go to the chorus". A section holds the chords, drone, rhythms, written layers, how loud each layer is and the time signature, but not the key, tempo or sound knobs. It always comes in on the next bar line, even when changes land right away. Saving under a name that exists replaces it. Sections are listed under Ask Kazoo in Train, to play, rename or delete, and are saved in this browser.
- **Signs for layers and sections:** "sign two mutes the bass" (again brings back what it was playing), "sign one goes to the chorus". The Rhythm menu in Train has the mute signs too.
- **"This sign":** "put that on this sign" means the one held up while saying it. Changing signs still only works in Train.
- **Muting by voice:** "mute the bass", "bring back the bass" (the one that was playing), "mute the chords".
- **Loudness of one layer:** "drums up", "make the bass a bit quieter". This was not in the plan. Before, "quieter drums" turned everything down.
- **Swing:** "make it swing", "more swing", "play it straight", and a slider in Settings, for 4/4, 3/4 and 5/4.
- **Raising or tilting the hand** can set the loudness of the layer that came in last.
- **Kept parts:** "keep this bass line as slap", "rename slap to rubber", or click the name.

**Dec 23, 2026: one evolving piece, in Strudel.** Bryan asked for Kazoo to build a piece with the Strudel language, where each request changes one layer and the rest keeps playing. This reverses the "own step grid" decision below.

- Each layer (drums, percussion, bass, riff) is one line of Strudel; one cycle is one bar. The chord progression, the drone and the built-in rhythms are layers beside them.
- Only Strudel's pattern engine is used (`@strudel/core`, `@strudel/mini`). It says what to play when; the app's clock, MIDI and sounds play it, so Logic still works and everything stays in time.
- AI-written code never runs as JavaScript. `core/strudel/evaluate.ts` parses it and allows only a list of Strudel functions.
- A plain beat with named instruments, adding or removing one, stopping the drums, and time signatures need no AI.
- **Licence:** Strudel is AGPL-3.0-or-later. Publishing an app that includes it means offering the app's own source under the same licence. Bryan chose that on Dec 23, 2026: the whole app is AGPL-3.0-or-later (see `LICENSE`), and Settings links to the source.
- Not tested: a real voice, or how well the AI model writes Strudel (the tests use a made-up reply).

## Where Kazoo was before this plan

Kazoo listens for its name, runs about a dozen commands through hand-written rules, and sends anything else to an AI model that may only call a fixed list of actions. It confirms on the video and has undo.

What's missing, found by reading `app/src/core/ai`, `app/src/bandmate` and Bryan's own test on Dec 21:

| Gap | What happens today |
|---|---|
| **No chord progressions** | The only chord action is "play this one chord now". Asked for a progression, the AI fires several chords in the same instant; nothing is spread over bars or loops. |
| **No new parts** | Four fixed rhythms. "Give me a funky bass line" can't be done. |
| **One command per sentence** | "Bring in the congas and go to the four" does only one of them, or goes to the AI. |
| **Narrow wording** | Rules are exact phrases. No "faster", "half time", "set intensity to 80", "E minor", "seventh chords on", "everything but the shaker". |
| **Mishearings** | Only "congas" has spelling fixes ("Congos", "Congress"). |
| **Nothing to look at** | The typed box is gone, so the only list of commands is in the manual. A miss without an AI key just says "add a key". |
| **Musical stops** | Only panic. No "drop out", "come back in", "fade out". |
| **Mic** | Audio streams to Google or Microsoft the whole time, starts without asking, and needs the internet. |
| **Loud rooms** | No way to talk to Kazoo without the wake word being heard cleanly. |

## What the research found

**Hearing.** Chrome 138 and later can run speech recognition on the computer: `processLocally = true`, after a one-time language pack of about 60 MB, then it works offline ([MDN guide](https://developer.mozilla.org/docs/Web/API/Web_Speech_API/Using_the_Web_Speech_API), [Chrome intent to ship](https://groups.google.com/a/chromium.org/g/blink-dev/c/VNOok2dbmHM/m/TQpe9shjCgAJ)). The same API takes a list of expected `phrases` with a boost of 0 to 10, which is exactly the fix for "congas" heard as "Congress" ([phrases](https://developer.mozilla.org/en-US/docs/Web/API/SpeechRecognition/phrases)). Two cautions: at launch, partial results were reported as not yet implemented on-device, which would slow "Kazoo, stop", and Edge isn't confirmed. Both must be tested on Bryan's machine, with the cloud recognizer as the fallback.

**Changed:** the voice plan's route to private listening was a trained openWakeWord model plus Moonshine. openWakeWord does run in the browser (three ONNX models plus voice detection, 80 ms chunks; [write-up](https://deepcorelabs.com/open-wake-word-on-the-web)) and MoonshineJS exists as an in-browser recognizer with a Web Speech look-alike ([README](https://unpkg.com/@moonshine-ai/moonshine-js@0.1.29/README.md), beta). But the browser's own on-device recognizer gets privacy and offline use today with no model to train and nothing to download but the language pack. Use it first. Keep the others as later engines behind the same `listenContinuously` function.

**Usability of voice.** Voice has nothing to look at, so people don't know what it can do. The standard answers ([Designing Voice User Interfaces, ch. 2](https://oreilly.com/library/view/designing-voice-user/9781491955406/ch02.html); [Nielsen's heuristics applied to voice](https://uxdesign.cc/10-usability-heuristics-for-voice-user-interface-design-69ad9ea4f166)): show examples where there's time to read them; confirm by doing it and saying so, with undo, instead of asking "are you sure"; treat "heard nothing", "didn't understand", and "understood but can't" as different errors, each naming the nearest thing that works; never blame the speaker. Shipping products are narrow: UA LUNA's voice control is a fixed English command list ([UA](https://help.uaudio.com/hc/en-us/articles/39211229674132)), and Melosurf puts an LLM over Ableton's API ([MusicRadar](https://www.musicradar.com/music-tech/is-this-the-future-of-the-daw-melosurf-is-a-voice-controlled-ai-assistant-that-lets-you-talk-to-ableton-live)). Neither is built for someone mid-performance.

**AI-written parts.** JAMMIN-GPT had GPT-4 write Ableton clips and found: pick the output format for the model, don't let it choose; chord symbols can't carry rhythm; ABC notation drifts to folk; give context (instrument, key); only ask for what MIDI can express ([paper](https://arxiv.org/html/2312.03479v1)). OpenRouter supports strict JSON schemas and tool calls ([docs](https://openrouter.ai/docs/guides/features/structured-outputs.md)).

**Changed:** the voice plan had the AI write Strudel mini-notation. This plan uses the app's own step grid instead (the format `PatternPlayer` already plays): steps on a 16th-note grid, with bass and riff notes written *relative to the current chord*. Reasons: parts follow the drummer's chord signs for free, which absolute Strudel notes don't; the same pattern works in 4/4, 3/4 and 6/8 by grid length; validation is a few range checks; no new dependency. Strudel can still be added later as an input format.

## Kazoo and hand signs together

Added Dec 21 after Bryan asked how the two should combine. The session is a small stack of **layers**: chords (a held chord or a loop), drone, each rhythm, each part Kazoo writes. Voice builds and reshapes layers; signs play them, because that is the fast part mid-groove. "Undo" always steps back through Kazoo's changes.

**A chord sign while a progression loops.** One default, two alternatives:

| Behaviour | What happens | How it's chosen |
|---|---|---|
| Take over (default, built) | The sign's chord plays and the loop ends | nothing to do |
| Add to the loop | Each signed chord is appended, one bar each, until "loop it" | "Kazoo, add my chords" |
| Swap a slot | The sign replaces the chord in the current bar; the loop goes on | Advanced setting |

Other signs while a loop plays: rhythm, drone and scene signs act on their own layer and leave the loop alone. Chord off and panic end it.

**Signs that control what Kazoo added**

- "Kazoo, put that on sign two" (built). Later also "on this sign", meaning the one being shown.
- Signs to mute or bring back a layer, or go to a saved section.
- Option: height and tilt steer the layer added last instead of the two fixed knobs.

**Sections and changes over time:** "save this as the chorus" / "go to the chorus"; "build over eight bars"; "drop out for four, then back in"; "end on the one"; "up a whole step at the next bar"; half time; swing.

**Easy and Advanced settings.** Easy: key, tempo, time signature, when changes land, Kazoo on/off. Everything else is Advanced and collapsed. Every setting has a default that works untouched.

**No separate settings mode (Bryan, Dec 21).** Kazoo is one voice for everything: music, settings and signs. "It keeps firing by accident" said to Kazoo changes the right setting, shows old value → new value, and can be undone. The typed box in Train is the same Kazoo, for noisy rooms.

**Signs by name (built Dec 21).** "Sign one is called position one" renames a sign, and its old name keeps working. "Position one should turn the congas on and off", "put a two five one on sign two" and "put that on sign two" (the last thing Kazoo added) change what a sign does. All of it works without the AI and can be undone.

## The plan

Each stage ships on its own. Order is by what Bryan hit first.

### Stage 1: chord progressions (built Dec 21, 2026)

- New `ProgressionPlayer` in `core/`: a list of `{degree, bars}` that loops, changing chord on bar lines through the scheduler (same look-ahead as rhythms), in the current time signature. It drives the same chord the signs drive, so pad, keys, bass, bass groove and arpeggio all follow.
- A chord sign or "go to the four" takes over and stops the progression (the gestures always win). "Stop the progression" ends it and its chords on the next bar while rhythms carry on; "chord off" and panic stop it too.
- Kazoo action `play_progression(degrees, bars_each?, loop?)`. Local rules understand "one four five", "play a one six four five", "two bars each", and named ones: "twelve bar blues", "the fifties progression", "pop progression" (I V vi IV), "two five one". Anything looser ("something sad in four chords") goes to the AI, which calls the same action.
- The now/next display shows the progression and where it is. Undo restores the previous one.

### Stage 2: understand more, miss less

- Replace the regex chain in `core/ai/router.ts` with a small table-driven grammar: each command is a set of trigger words plus typed slots (number, knob, rhythm, key, meter, on/off). One sentence can hold several commands joined by "and" / "then".
- Word repair before matching: each word is snapped to the nearest known command word (edit distance and a table of real mishearings), so "Congress", "base", "shaker's", "for chord" resolve.
- New local commands: faster / slower / "tempo up ten" / half time / double time; "set intensity to 80", "space all the way down"; key ("E minor", "up a whole step"); seventh chords, metronome, when changes land; "everything but the shaker", "just the congas", "bring it all in"; drop out / come back in / fade out (musical stops, at the bar); "what's playing?"; "what can I say?"; switch vocabulary; "listen off".
- Three kinds of miss, each with its own line: nothing after the name ("Yes? …" then quietly gives up), not understood (shows what it heard and the nearest command: *Did you mean "bring in the congas"?*), understood but not possible (says why and the nearest thing).
- A test corpus of about 200 real sentences with the expected action, including recognizer misspellings. Every new mishearing found in use gets added.

### Stage 3: see what Kazoo can do (Train only, never Play)

- The Easy/Advanced settings split described above.
- A Kazoo panel in Train: a typed box (for noisy rooms and blocked mics), example chips that run when clicked and change with what's playing, and the last few exchanges with an Undo button.
- "Kazoo, what can I say?" opens a one-screen command sheet, grouped like the manual.
- Captions on the video in the performance text size, staying until the change is actually playing.
- The AI key state and the session's request count shown in the panel, so a missing key is obvious before a gig.
- The on-page debug log is being built in the main build thread; this panel links to it, and doesn't duplicate it.

### Stage 4: hear better, privately

- On first Start, ask once in one sentence whether to turn on the mic for Kazoo, saying where the audio goes. Yes / Not now. Fix the first-screen text that implies nothing leaves the computer.
- Use on-device recognition when the browser has it: check `SpeechRecognition.available`, offer the one-time download, set `processLocally`. Fall back to the cloud recognizer, and show which one is in use (a small "on this computer" / "via Google" tag).
- Pass the command words as `phrases` with a boost, rebuilt when vocabulary or rhythm names change.
- Push-to-talk: hold a key (and later a foot switch or MIDI pad) and the whole sentence is the command, no wake word. For the loudest songs.
- Measure "Kazoo, stop" latency on-device vs cloud on Bryan's machine before making on-device the default.

### Stage 5: new parts on request

- Action `play_part(part, bars, steps, name, tags)`, where part is bass, riff or percussion, and steps use the grid described above. Checked for range and grid length before anything plays; a bad one is refused with a reason the AI can fix in one retry.
- `PatternPlayer` takes custom patterns alongside the four built-ins, one per part, starting on the next bar. They layer with everything else and follow chords and progressions.
- The request sent to the AI carries key, tempo, time signature, current chord or progression, and what's already playing, plus two worked examples per part.
- Pattern library, as already agreed: "keep this", local tag match before any AI call, "from scratch" to force a new one. Identical requests replay from a cache. A list in Settings to rename, re-tag and delete.

### Stage 6: signs and Kazoo together

- "Add my chords", swap a slot, "on this sign", layer mute signs, sections, and changes over time, as described above.

### Stage 7: later

- **Built on `kazoo-hearing`.** A "Kazoo" wake word and speech-to-text on this computer, for browsers without recognition of their own. Not with openWakeWord and MoonshineJS as first written here: [what was chosen instead](../research/kazoo-hearing.md).
- **Built on `kazoo-hearing`.** Talkback mic selection, for Kazoo's own hearing and also for the browser's: Chrome and Edge 135 and later can listen to a chosen microphone.
- Foot switch and MIDI pad for panic and push-to-talk.
- A rehearsal log: every trigger, transcript, action and AI cost, to tune thresholds from real use. **Built.**

## What stays the same

- Kazoo only follows commands. No autopilot.
- A stop always wins, never waits on the network, and cancels an AI request in flight.
- No sound from Kazoo itself.
- One owner per MIDI channel; the contract in `logic-integration.md` doesn't change. Progressions use the existing chord channels, and AI parts use 5, 6 and 10.
- Code layout: pure logic and tests in `core/`, browser APIs in `services/`, wiring in `bandmate/`, no logic in components.

## How it will be checked

- Unit tests for every stage (progression timing against a fake clock, the sentence corpus, the part validator, library matching).
- The Playwright run with simulated speech for the end-to-end paths: progression over 6/8 congas, two commands in one sentence, a miss with a suggestion, typed input, undo.
- Bryan's real voice and real hands remain the test no script covers. Each stage ends with a three-line "try this" list.
