# Kazoo controls the whole app

Dec 23, 2026. Build plan. It carries out [voice-control-architecture.md](../architecture/voice-control-architecture.md) and extends [kazoo-roadmap.md](kazoo-roadmap.md). It assumes `simple-settings` and `strudel` are on main; building in Kazoo's files starts only then.

**Goal.** Bryan says one plain sentence and Kazoo changes any setting or runs any action, or says clearly that it can't. In Play that sentence is all Kazoo ever asks of the drummer.

## Status (Dec 24, 2026)

| Stage | State |
|---|---|
| 1. List and gate for settings | Built, live |
| 2. Local rules and questions | Built, live |
| 3. Actions in the list | Built, live |
| 4. Stricter AI step, undo per command | Built, live; not yet tried with the real AI |
| 5. Sentence tests | Built, live |
| Modifiers by voice | Built on `kazoo-modifiers` |
| 6. Model test | Ready on `kazoo-hearing`: `npm run compare-models`. **Not run.** Needs Bryan's go-ahead (about $2, never over $5) and an OpenRouter key |
| 7. Learned phrases | Built on `kazoo-hearing` |
| 7. Sign controls after the redesign | **Not done** |

**Choices made while building stages 3 to 5** (all easy to change):

- Music the AI has to write gets 12 seconds in total, a caption such as "Writing a bass line…" at once, and one retry when the code can't be played. Everything else keeps 2.5 seconds. Which one it is, is decided from the sentence: it names a layer (bass line, riff, drums, melody) or a style ("make it busier").
- The model's thinking is off for Haiku. Sonnet can't switch it off, so it gets the lowest level.
- A saved AI model that is no longer in the list becomes the default one.
- Music can't be started before "Start camera + sound"; Kazoo says so.
- By voice, a modifier can be added, changed and removed, in Train. Recording its move is done by hand.
- "On the next bar" and "right away" in a request count for that request only. "On the next beat" is refused with the two timings that exist. A setting can't wait for the bar.
- Half a command ("drop out for…") does nothing, even after the wait for the rest.
- "Let's have a break" goes to the AI; "a break for four bars" drops out.
- Only a control's name ("metronome") tells how it is set and what to say. It changes nothing.
- Undo says so when something can't be undone: a cleared log, a scene that has started.
- The Stop sign, and "pause", also cancel what the AI is still working on, so a late part can't start after a pause.
- AI requests are at least 0.5 seconds apart (it was 2), so a quick second request gets its answer within 3 seconds. The limit of 300 requests per page load stays.

**Choices for modifiers by voice:**

- What a modifier can do comes from the same list as the menu in Train, so a chord sign gets chord changes and Stop gets other stops.
- Kazoo adds the modifier and selects its sign, with Record in view. You press Record yourself.
- A sign can be named by what it does ("the four chord"). If two signs or two modifiers fit, or the number of bars is missing, Kazoo asks which.
- "Make sign two minor" changes nothing: Kazoo says how to add that modifier. "Make Stop minor" is refused.
- The same modifier isn't added twice, nor where another sign already shares it.
- A recording is never lost by voice. A modifier without a recording can be removed, and undo brings it back. One with a recording is refused: Kazoo brings its row into view in Train, where you remove it by hand. Changing what a modifier does keeps its recording.
- Undo never removes what was recorded after the command, and puts signs back in the sign set they belong to.
- An undo and a change to modifiers can't be in one request.
- Asking which modifiers a sign has or can have also works in Play.

**Known and left as is:** "undo" in Play can reverse a change that is only made in Train.

**For the user manual's weekly update:**

- What can be said, by area, and "what can you do with…?"
- Pause and carry on, against "Kazoo, stop"
- What only works in Train, and what is only done by hand
- Going to Train and Play, opening Settings and clearing logs by voice
- "Signs fire while I drum" and "my signs get missed"
- "On the next bar" and "right away" in a request
- Adding, changing and removing modifiers by voice
- What undo puts back, and the "Writing…" caption

## 1. One control list

Everything a person can change or trigger is described once, in `app/src/core/controls/`. Each entry has:

- `id`, the on-screen `label`, and `says` (other words people use for it)
- `kind`: on/off, number (min, max, step, default, unit), choice (options), or action (typed arguments)
- `get` and `set` (or `run`), so reading, changing, the reply and undo all use the same code
- `voice`: **always**, **Train only**, or **never** (with `where`: the place to do it by hand)
- `ready()`: an optional check that returns a reason when the control can't work right now
- `timing`: whether "right away" / "next bar" applies (music actions only)

The Settings screen, saved-value checks, local voice rules, the AI's tool definitions, Kazoo's help and the manual's settings table are all built from this list. A test fails if a control on screen is missing from the list.

## 2. What you can say, for every control

These forms are generated from the list, so a new control gets all of them with no extra work. None of them needs the AI or the internet.

| Kind | Change it | Ask about it |
|---|---|---|
| On/off | "metronome on", "turn off the metronome", "toggle the metronome" | "is the metronome on?" |
| Number | "tempo 120", "set hold time to 300", "tempo up", "up 10", "a bit more", "a lot less", "all the way up", "half", "double", "back to normal" | "what's the tempo?", "how high can it go?" |
| Choice | "raising my hand controls space", "time signature six eight" | "what is it on?", "what are the choices?" |
| Action | "bring in the congas", "drop out for four bars", "go to Train", "clear the log" | "what's playing?" |

Rules that apply to all of them:

- **A request is a request, however it is phrased** (decided by Bryan, Dec 23, 2026). "Turn on the metronome", "can you turn on the metronome?", "could you…", "would you…" and "how about…" all do it, if Kazoo can.
- **A question about how things are only gets an answer.** "Is the metronome on?" and "what's the tempo?" ask for nothing to change, so nothing does. These are checked before commands. Today "is the metronome on?" turns it on.
- **Several in one sentence**: "metronome on and tempo 100". If any part is invalid, nothing is applied.
- **Follow-ups** refer to the last control touched, by voice or by hand: "a bit more", "more", "again", "put it back", "what was that?".
- **Out of range**: use the nearest legal value and say so ("Tempo 220, the highest").
- **Unknown value**: refuse and list the choices. Never guess.
- **Already so**: "Metronome is already on."
- **Two controls fit** ("sensitivity"): Kazoo asks "Signs fire, or knob sensitivity?" and the next few words answer it without the wake word. If no answer comes in 8 seconds, nothing happens.
- **"Don't" and "not"** in a command are never read as the command itself.
- **Undo** reverses only what that command changed. Changes made by hand since are kept.
- **Stop** stays outside all of this. It never waits for the list or the AI.

## 3. "Can you…?" gets a clear answer

The answer comes from the list, never from the AI's opinion. The AI may only match loose wording to an entry. There are exactly four answers:

| Situation | Kazoo says |
|---|---|
| In the list, allowed by voice | **"Yes."** plus one thing to say, such as *Yes. Say "tempo 120" or "faster".* |
| Allowed, but not ready | **"Not right now"** plus the reason: *tempo is following Logic.* |
| In the list, not allowed by voice | **"I can't do that"** plus where to do it: *I can't do that: deleting is only done by hand, in Train.* |
| Not in the list | **"I can't do that"** plus the nearest thing it can do |

"What can you do?" answers by area (music, settings, signs, the app), and "what can you do with tempo?" lists the forms above.

**Decided by Bryan, Dec 23, 2026:** when "can you" comes with a complete request ("can you set the tempo to 120?"), Kazoo does it immediately, with no yes/no first, and shows the result ("Tempo 90 → 120"). Only when it can't does it say so: "I can't do that", plus the reason or the nearest thing it can do, superimposed over the video. The answers in the table are for questions that don't say what to do ("can you change the tempo?"), and they show over the video too.

## 4. What voice may touch

| Voice | Controls |
|---|---|
| Always | Tempo, key, time signature, when changes land, 7th chords, metronome, signs fire, hold time, motion limit, what raising and tilting control, knob sensitivity, chord signs during a loop, knobs and ramps, chords, loops, drone, rhythms, drums, written parts, drop out / come back / fade, scenes, kept parts (play, keep), "signs fire while I drum" and "my signs get missed", panic, listening off, undo, status, help, Train / Play, open and close Settings, show or clear a log |
| Train only | Sound comes from (This computer / Logic), AI model, speech on this computer, switch sign set, rename a sign, change what a sign plays |
| Never | AI key, the separate MIDI output, clock and mute controls (use "Sound comes from"), deleting anything (signs, sets, kept parts, Clear all), loading and saving files, starting the camera, recording a sign, tap tempo (say "set a tempo" instead: a spoken tap is never on the beat) |

"Train only" exists because one misheard word on those could silence a show. Recording and editing signs by voice wait for the sign redesign in "Add movements that modify signs"; sign controls go through one small adapter so that redesign can replace it.

Also added: a "pause" and "carry on" action matching the Stop sign, so "stop" by voice (panic) and the Stop sign (pause) no longer share one word for two things.

## 5. The AI only translates

- One model call per request. The app words the reply itself: old → new for numbers, "Metronome on" for switches. Never "Done."
- 2.5 second limit, then "Didn't get that". A late answer is dropped. Music it has to write gets 12 seconds and one retry.
- The model's extra thinking is off.
- It is told the last few commands, including local ones.
- Its arguments are checked against the list. Invalid JSON, unknown words and empty arguments are refused, not run.
- It can always ask or decline; that text is shown as is.
- All of its calls are checked before the first one runs: a request happens completely or not at all.

## 6. Known faults this fixes

Questions that act; "turn the metronome down" turning it on; unknown on/off words becoming "off"; empty arguments silencing the band through `drop_out`; `chord_signs_during_loop = add` not starting a loop; undo reverting hand changes; Kazoo reassigning the built-in Stop sign; no AI time limit.

## 7. Stages

Each stage is one or more small commits on branch `kazoo-controls` (stages 1 and 2) or `kazoo-actions` (stages 3 and 4), in the worktree `.worktrees/kazoo-controls`, with its tests, and ends with a three-line "try this" list for Bryan.

1. **List and gate for settings and the top bar.** Screen, saved values and AI tools read it. Nothing looks different.
2. **Generated local rules and questions**, including "can you", help by area, follow-ups and the two-controls question.
3. **Actions in the list**: music actions, app actions, pause, the Train-only rule and "not right now" checks.
4. **Stricter AI step and per-command undo.**
5. **Sentence matrix.** A generated test says every form in section 2 to every control, plus about 200 hand-written sentences with mishearings and half-heard sentences. Browser tests feed partial speech too.
6. **Model test**, Haiku 5.5 against DeepSeek V4.1 Flash, under $5. Needs Bryan's go-ahead and an OpenRouter key.
7. **Later**: learned phrases, sign controls after the redesign, the manual's weekly update.

## 8. How the work is run

Fable 5.2 plans, writes each stage's brief and reviews the result. Opus 5.6 does all reading, building and testing on Bryan's PC, one stage at a time, because the laptop is the bottleneck. After a failure only the failing tests are re-run; the full suite runs once per stage. A finished stage is marked for the merge train, which lands on local main and pushes nothing.

Not checked by any script: Bryan's real voice over real drums.
