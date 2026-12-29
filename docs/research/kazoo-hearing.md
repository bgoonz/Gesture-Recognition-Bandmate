# Kazoo's own hearing

Dec 29, 2026. Built on the branch `kazoo-hearing`. This is stage 7 of the [Kazoo roadmap](../plans/kazoo-roadmap.md): hear "Kazoo" on the computer itself, turn speech into text in browsers that can't, and choose which microphone Kazoo uses.

**In short**

- Settings has "Kazoo hears with". The browser's own recognition stays the default. "Kazoo's own hearing" sends no sound anywhere, needs no internet and is meant for browsers without recognition too. It was tried in Chrome only.
- It is **less sure of itself than the browser's**. With 12 computer-made voices, 8 were stopped by their first "Kazoo, stop". Two voices were hardly ever heard, because the "K" of Kazoo was swallowed.
- It was never tried with a real voice, a real room or real drums. That is the next thing to find out.
- Whichever way Kazoo hears, the Stop sign, Panic and Esc remain the sure ways to stop.

## What it does

1. A small model listens to everything for two words only: "Kazoo" and "stop". Nothing is written down yet.
2. After "Kazoo", a second model turns the next words into text, four times a second.
3. That text goes to the same code as the browser's. All the rules and checks are the same.

"Stop" is watched by the small model, so "Kazoo, stop" doesn't wait for the second one. While K is held, or when Kazoo has asked a question, the second model listens without the name.

| Where | What |
|---|---|
| `app/src/core/hearing/` | The logic, tested without a browser: sound to spectrum, the search for the two words, words from the second model, and `ears.ts`, which combines them |
| `app/src/services/hearing/` | The models in a worker, the microphone, and the downloads |
| `app/src/services/listen.ts` | Picks one of the three ways of hearing |
| `app/scripts/fetch-hearing.mjs` | Downloads the models when the app is built, and checks that they are the right ones |

## How well it does

Measured on Dec 29 with 12 computer-made voices (Kokoro and Piper), once in silence and once with a computer-made drum beat 3 dB quieter than the voice. Each sentence was said once. "Right" means Kazoo understood the right command.

| Said | Right, in silence | Right, over drums |
|---|---|---|
| "Kazoo, stop" | 8 of 12 | 8 of 12 |
| "Kazoo, bring in the congas" | 10 | 7 |
| "Kazoo, stop the drums" | 8 | 7 |
| "Kazoo, go to the four chord" | 10 | 5 |
| "Kazoo, tempo one twenty" | 11 | 8 |
| "Kazoo, undo that" | 7 | 4 |
| "Kazoo, turn off the metronome" | 11 | 8 |
| 48 sentences without "Kazoo" | 0 woke it | 0 woke it |

- **Speed.** "Kazoo, stop" was recognized 0.14 to 0.37 s after the end of the word, typically 0.3 s. The app then waits a third of a second for more words, as it always did.
- **Misses, not mistakes.** Most failures were silence: the name wasn't heard. Some were a misheard word that went to the AI, or would have. Once, over drums, "stop the drums" became a request for a drum beat.
- **Load.** Between an eighth and a fifth of one processor core while listening, in the test machine, plus a tenth of a second of work for each look at the words. It runs beside the music and the picture, not in their way.
- **Size.** 48 MB of models and 15 MB of runtime, downloaded once when it is first chosen, and kept.

**What made it better.** The small model looks at sound in blocks of a third of a second, and a word that falls badly across two blocks is missed. Two copies now listen half a block apart. Over drums that took "Kazoo, stop" from 5 to 8 of 12, and it also hears it sooner. It also accepts a few spellings of the name ("gazoo", "cazu").

**Limits of these numbers.** Computer voices are clearer than people, and a mixed-in beat is not a drum kit in a room. 48 sentences are too few to promise that it never wakes by itself.

## Choices, and why

**It is off by default.** The browser's recognition hears better, and nobody has measured both with Bryan's voice.

**No quiet switch to the online way.** When Kazoo's own hearing fails, it says so. Falling back would send sound away that someone chose to keep.

**In a browser without recognition,** "Yes, listen" turns on Kazoo's own hearing, after saying what it downloads.

**Not the name here and the words online.** It would need the internet and a second start of the recognizer, so "Kazoo, stop" would get slower.

| Considered for the name | Verdict |
|---|---|
| [sherpa-onnx keyword spotting](https://k2-fsa.github.io/sherpa/onnx/kws/index.html), GigaSpeech 3.3M model | **Chosen.** Any word without training; 5 MB; Apache-2.0 |
| [openWakeWord](https://github.com/dscripka/openWakeWord) | Needs a "Kazoo" model that we would train first. The better road if real voices are missed too often |
| Larger streaming models (LibriSpeech, NeMo) | Heard "Kazoo" as "you" or "temple", or were 131 MB |
| General speech-to-text for everything | Hears a leading "Kazoo" as "As you", and would write down all talk |

| Considered for the words | Verdict |
|---|---|
| [Moonshine](https://github.com/moonshine-ai/moonshine) tiny, English | **Chosen.** 43 MB, made for short sentences; MIT |
| Moonshine base | Somewhat better, but 140 MB |
| MoonshineJS, vosk-browser | Not updated since July 2025 and 2022 |
| Kroko | Licence unclear |

The npm package of sherpa-onnx only runs in Node, so the models run with [onnxruntime-web](https://www.npmjs.com/package/onnxruntime-web) (MIT) and the search is our own code, after sherpa-onnx's method.

## Licences

The app is AGPL. Everything added may be used in it, also commercially:

- onnxruntime-web: MIT. Moonshine **English** models: MIT. Its other languages are for non-commercial use only, so don't swap one in without checking.
- The keyword model: Apache-2.0. **One thing to know:** it was trained on GigaSpeech, whose recordings are shared for research only. The model's makers publish the model itself under Apache-2.0. Worth another look before selling the app.

## Choosing a microphone

"Kazoo's microphone" in Settings lists what is plugged in. When the chosen one is gone, Kazoo uses the usual one and says so.

The roadmap said that the browser's recognition always uses the computer's usual microphone. That is no longer so: `SpeechRecognition.start()` [takes a microphone](https://caniuse.com/mdn-api_speechrecognition_start_audiotrack) in Chrome and Edge from version 135 ([announcement](https://groups.google.com/a/chromium.org/g/blink-dev/c/4ibjEVQ-i0s)). In a browser that can't, Kazoo says to use its own hearing.

With the usual microphone nothing changed: recognition starts exactly as before.

A microphone is chosen by hand only. Choosing the wrong one by voice would leave Kazoo deaf.

## Try this

1. In Settings, set "Kazoo hears with" to Kazoo's own hearing and wait for "Kazoo now listens on this computer".
2. Say "Kazoo, stop" twenty times in your normal voice, near and far, and count.
3. The same with music on, and with someone tapping on a table.
4. Talk for ten minutes without the name. Does it ever wake?
5. Compare with the browser's recognition.

If fewer than 18 of 20 are heard, the next step is a "Kazoo" model trained with openWakeWord, with some of your own recordings.

## For the next manual update

- Settings: "Kazoo hears with" and "Kazoo's microphone"; the old switch for recognizing speech on this computer is now one of the choices.
- Kazoo: "Remember what you said?" in Train, and the list of learned phrases.
- Setup and troubleshooting: Kazoo also works without Chrome or Edge, with its own hearing.
