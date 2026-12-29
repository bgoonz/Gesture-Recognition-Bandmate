# Voice control architecture

Written December 23, 2026. Research and a recommendation; nothing here is built yet. It is based on the code on `main` at 9f37b09. No AI model was called for this, so the model comparison uses published prices and speeds, not our own test.

**Questions:** how should Kazoo's voice control be built so that every control can be changed reliably by voice? Should a cheaper model such as Kimi K2 or DeepSeek do the tool calling? Should all settings be JSON, so that the result is deterministic?

## Short answer

1. **Yes to settings as data. It is the most valuable change.** Describe every control once, in one list. The screen, the voice rules, the AI's tools and the safety checks all read that list.
2. **The AI should only translate.** It turns a loose sentence into a small JSON command. Ordinary code checks the command and carries it out. Common commands never reach the AI.
3. **Kimi is not a saving.** Kazoo already uses Claude Haiku 5.5, which costs about a fifth as much. DeepSeek V4.1 Flash can be cheaper still and is worth testing.
4. **Cost shouldn't decide it.** A gig with 200 AI requests costs roughly 4 cents to $1.25 with any of them. Choose on correct commands and speed.

## What "deterministic" can mean here

| Step | Can it be deterministic? |
|---|---|
| Hearing the words | No. Drums and mishearing affect it |
| Known phrase to command | **Yes**, with local rules |
| Loose phrase to command | No. An AI can read the same sentence two ways |
| Checking and carrying out a command | **Yes**, always |

So JSON doesn't make the AI deterministic. It limits what a wrong guess can do: only a real control, only a legal value, always shown, always undoable.

## What exists today

Much of this design is already in place. Kazoo tries local rules first and sends the rest to the AI. The AI can only pick from 32 tools, and both routes end in the same code (`executeTool`). Saved settings are already JSON.

The gaps:

| Gap | Effect |
|---|---|
| A setting's name, range, default and wording are repeated by hand in up to six places | They drift apart. The screen says "Sign sensitivity" and the AI says "strictness", and the two numbers run in opposite directions |
| 7 settings have no local rule: hold time, sign sensitivity, motion limit, height knob, tilt knob, knob sensitivity, mute browser sound | They need the internet and an AI key |
| MIDI output, clock input, AI model and on-device speech can't be changed by voice | Settings says any setting can |
| The AI's arguments aren't checked against the tool definitions, and every `change_setting` value is plain text | An unknown timing word silently becomes "right away"; an unknown on/off word becomes "off" |
| Local rules match loosely | "Is the metronome on" turns it on. So does "turn the metronome down" |
| The AI request has no time limit | A slow reply could change the music long after it was asked for |
| Each AI action takes at least two model calls: one to act, one to word the reply | Roughly twice the wait and cost |
| Undo restores all settings | It also reverts changes made by hand since |

### Already being fixed

On `main` at 9f37b09, "Kazoo, stop the congas" can stop everything, because Kazoo acts as soon as it hears "Kazoo, stop". The fix is on the `strudel` branch. Keep tests that feed it partial sentences, since the tests on `main` missed this.

## Recommended design

```
"Kazoo, ..."     typed box     screen control     hand sign
      |              |               |                |
      v              v               |                |
  1. stop words ---------------------|----------------|--> stop now
      |                              |                |
  2. local rules --(no match)--> 3. AI translator      |
      |                              |                |
      +--------- JSON command -------+----------------+
                       |
                4. one gate: known control? legal value? allowed by this source?
                       |
                5. apply, show old -> new, remember for undo
```

### One catalogue

Each control is described once:

```ts
{
  id: "sign_sensitivity",
  label: "Sign sensitivity",
  type: "number", min: 50, max: 160, default: 100, step: 5, unit: "%",
  says: ["sign sensitivity", "sensitivity", "strictness"],
  help: "Higher reacts to more signs. Lower means fewer accidental triggers.",
  section: "everyday",
  voice: true,
}
```

From this the app builds the Settings screen, saved-value checks, the local rules ("set X to N", "X up", "turn X off", "what is X"), the AI's tool definitions, and the settings table in the manual. A test fails if a control is missing from any of them. A new setting then gets voice control automatically.

VS Code works this way: extensions declare settings with [a type, default, range and description](https://code.visualstudio.com/api/references/contribution-points), and that one declaration drives both its settings screen and its validation.

Keep the catalogue as typed TypeScript in `app/src/core/controls/`, not a loose `.json` file. It is still plain data, but the compiler catches mistakes. Actions such as "bring in the congas" or "drop out for four bars" go in the same catalogue, with their own arguments.

### One command format

```json
{ "do": "set", "control": "sign_sensitivity", "value": 85 }
{ "do": "nudge", "control": "tempo", "by": 5 }
{ "do": "run", "action": "drop_out", "bars": 4 }
```

A sentence can produce several. If any one is invalid, none is applied.

### One gate

- Refuse unknown values; never guess. "Set timing to purple" gets "I can do right away, next beat or next bar."
- When a number is out of range, use the nearest legal value and say so.
- Undo reverses only what that command changed.
- Some controls should be off limits by voice: the AI key, and probably the MIDI ports, because one misheard word there could silence a show. Correct the text in Settings to match.

### A stricter AI step

- **One call, not two.** The app already knows the result, so it can word the reply itself ("Sign sensitivity: 100 → 85").
- **Time limit of about 2.5 seconds**, then "Didn't get that". Drop a late answer if a newer command has arrived.
- **Turn the model's extra thinking off.** It is on by default for [Haiku 5.5](https://openrouter.ai/anthropic/claude-haiku-5.5) and for [DeepSeek's own API](https://api-docs.deepseek.com/api/create-chat-completion/), and this is a simple translation job.
- **Tell it the last few commands**, including those handled locally, so "a bit more" works.
- **Always leave it a way to ask or decline**, so it isn't pushed into a wrong action.
- **Learn phrases.** When the AI understands a new wording correctly, offer in Train to remember it. From then on it is a local rule: instant, free and the same every time. Built on `kazoo-hearing`; see [below](#learned-phrases).

Checking arguments matters because that is where voice systems tend to go wrong. In [one 2026 study](https://arxiv.org/html/2605.15104), the largest group of failures (40 to 57%, depending on the model) had the right tool with a wrong value. In [another](https://arxiv.org/html/2604.22821), the best speech model got 92% of direct commands right but only 33% of requests where the meaning was implied. Those studies used other models and tasks, so treat them as a warning, not a forecast.

Home Assistant offers the same order as a setting: its ["prefer handling commands locally"](https://www.home-assistant.io/blog/2025/02/13/voice-chapter-9-speech-to-phrase/) option tries the built-in rules first and sends only what they don't understand to the AI.

## Which model

Prices are per million tokens on OpenRouter, from pages dated December 18 to 23, 2026. "First response" is OpenRouter's typical (median) delay before a reply starts, not the full wait.

| Model | Input / output | First response | 200 requests today | Verdict |
|---|---|---|---|---|
| [Claude Haiku 5.5](https://openrouter.ai/anthropic/claude-haiku-5.5) (in use) | $0.10 / $0.50 | about 0.9 s | about $0.22 | Keep until something beats it in our test |
| [DeepSeek V4.1 Flash](https://openrouter.ai/deepseek/deepseek-v4.1-flash-1214), low-cost host | $0.02 / $0.10 | about 0.4 s | about $0.04 | **Test first** |
| DeepSeek V4.1 Flash, faster host | $0.105 / $0.42 | about 0.3 s | about $0.23 | Same price as Haiku, possibly quicker |
| [Kimi K2.6](https://openrouter.ai/moonshotai/kimi-k2.6-20260420) | $0.57 / $2.40 | 0.4 to 0.7 s | about $1.25 | Costs more; no reason to start here |
| [Kimi K2 (0905)](https://openrouter.ai/moonshotai/kimi-k2-0905:nitro) | n/a | n/a | n/a | No longer served since December 2 |

The cost column is our estimate: two calls per request, about 5,000 tokens in and 100 out per call, no caching discount. Moving to one call halves it.

**Hosts vary.** The same open model runs at many companies with different speeds and quality. OpenRouter already [favors hosts that return valid tool calls](https://openrouter.ai/docs/guides/routing/auto-exacto) when a request has tools. We can also [require support for every option we send, and exclude hosts that collect data](https://openrouter.ai/docs/guides/routing/provider-routing). The model stays a setting, so switching is one line.

### Why not a model on the computer?

Not yet. Bryan's PC has only built-in Intel graphics.

- **Chrome's built-in model** asks for [16 GB of memory, 4 or more processor cores and 22 GB of free disk](https://developer.chrome.com/docs/modern-web-guidance/guides/built-in-ai/language-model). It can be held to a JSON format, but it isn't in every browser.
- **[FunctionGemma](https://ai.google.dev/gemma/docs/functiongemma/model_card)** is about 288 MB and built for this job. It scored 58% on Google's phone-command test, and 85% after extra training. We would need our own training sentences, and 85% is too low on stage.

Better local rules give the same offline benefit now. The sentences we collect would be the training data if we try this later.

## How to pick the model

Run the same test on Haiku 5.5, DeepSeek V4.1 Flash and Kimi K2.6:

- About 60 sentences that local rules don't handle, including mishearings, unfinished sentences, two requests at once, and things Kazoo should refuse.
- Five runs each, since answers vary.
- Score exact command and values, wrong actions, and total time including the slowest 5%.

Suggested bar: at least 95% exactly right, no wrong action that stops or changes the music, and under 1.5 seconds for 95% of requests. These are our targets, not a standard. On the estimates above, all three together should cost under $5. It needs an OpenRouter key.

The test is written, and hasn't been run. In `app/`:

```
npm run compare-models                                  # what it would do and cost; sends nothing
OPENROUTER_API_KEY=… npm run compare-models -- --go     # runs it, about $2; stops before $5
```

It leaves a report in `app/logs/`. The sentences and the accepted answers are in `app/scripts/compare-models/sentences.ts`. `npm test` checks that each sentence really goes to the AI, and that the scoring works. One request to one model can be tried first with `--runs 1 --model haiku` (about 5 cents).

The accepted answers are our judgment. Read the misses in the report before blaming a model: some may deserve to be added.

## Learned phrases

- Offered when the AI understood a request and all of it was done. The offer waits in Train, under Ask Kazoo. **Nothing is learned without a click**, and nothing appears in Play.
- Never offered: music the AI wrote; anything about one sign or name; words that point at something ("that", "again", "the other one"); a step that led to an exact number ("a touch faster" → 95); an answer to a question from the AI; a request that was undone.
- Kazoo's own rules come first, "stop" above all. A learned phrase is only looked up when no rule understands the sentence, and only when all its words match, politeness aside. It then passes the same checks as any other request.
- Kept in this browser (`bandmate.phrases.v1`). Code: `core/ai/learned.ts`, `bandmate/lessons.ts`.

## Order of work

1. **Decide which settings stay.** The usability review suggests cutting about 18 options to five; Bryan hasn't decided yet.
2. **Build the catalogue and the gate** for settings only. Build Settings, saved-value checks and AI tools from it. Nothing should look different.
3. **Generate local rules** from the catalogue, covering the 7 missing settings and questions such as "is the metronome on?"
4. **Tighten the AI step:** one call, time limit, thinking off.
5. **Run the model test** and pick.
6. **Move music actions into the catalogue**, then add phrase learning.

Step 1 comes first so that settings we plan to remove or rename aren't moved. Strudel layers would be new actions in the same catalogue.

## Limits

- Prices and speeds change often. Recheck before choosing.
- Speeds are OpenRouter's general figures, not measured from Bryan's PC with Kazoo's prompt.
- The biggest unknown is still how well Kazoo hears over real drums. No model or format fixes a sentence that was heard wrong.
- The AI key sits in the browser. That is fine for personal use; a shared public version should go through a small server.
