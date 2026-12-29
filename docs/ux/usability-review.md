# Usability review: controls and settings

Dec 23, 2026. A review of the app on local `main` (9f37b09), asking one question: will someone get lost in this?

**How it was checked.** I read every screen's code, then ran a separate copy of the app in a test browser with a fake camera and simulated speech. Items marked **(tried)** were reproduced there. The rest come from reading the code or looking at the screens. Nobody was watched using the app, and no real hands, voice or drums were involved.

## Short answer

The worry about settings is justified, but the drawer is only part of it. The bigger problem is that **Play still looks like a workshop**, and that **the same idea often has several controls or several meanings**.

| Screen (1440 × 900, six signs) | Buttons, menus and fields |
|---|---|
| Play | 30 |
| Train, with one sign open | 63 |
| Settings, with two vocabularies | 26, in a panel about 2,000 px tall with Advanced open |

Five things actually misbehave. Fix those first, since they are small. Then build the performance view, then simplify Settings.

## 1. Things that misbehave

| # | What happens | Why it hurts | Fix |
|---|---|---|---|
| 1 | **Esc doesn't always stop the music. (tried)** After you use the Key menu, that menu keeps the keyboard. Esc does nothing, and pressing D for the drone changes the key to D. The same rule covers every menu and text field. | The emergency stop fails right after a common action. | Let Esc work everywhere, and release the keyboard after a menu choice. |
| 2 | **Esc in Settings stops the music and leaves Settings open. (tried)** | Esc closes panels nearly everywhere else, so people will press it mid-song. | With Settings open, Esc closes it. Panic stays on its button. |
| 3 | **"Kazoo, stop the congas" stops everything. (tried)** Kazoo acts on "stop" before hearing the rest. | A small request silences the whole band. | Wait briefly after "stop" for another word. This makes the spoken stop slightly slower. Esc, Panic and the Stop sign stay instant. |
| 4 | **The Stop sign forgets parts Kazoo wrote. (tried)** With congas and a written bass line playing, Stop then Stop again brings back only the congas. | "Carry on" doesn't carry on. | Save and restore written parts too. |
| 5 | **"Add my chords" ignores chords picked by name. (tried)** A sign set to "Chord IV" joins the loop. A sign set to "G" ends the loop, even though it is the same chord in D. | Two signs that look alike behave in opposite ways. | Let named chords join and swap too. |

## 2. Decisions worth changing

### Play shows the workshop, not the performance

Play has a MIDI channel table, a live MIDI log, a Kazoo debug log (open by default), 14 test buttons and a paragraph of instructions. The chord is 46 px tall, "next" is 15 px, and a lost Logic connection is a 12 px line under the video. The [Dec 21 research](ux-research.md) put this first, and it still isn't built. We have since added more to the screen.

**Change:** Play shows the chord, what's next, which parts are on, the beat, a small camera picture and Panic. Everything else goes behind one **Details** button.

### "Stop" means too many things

There is a Stop sign, Panic, "stop all", a Stop menu with three choices, "chord off" and "drop out". Worse, the same word does different things:

- The **Stop sign** pauses, and making it again carries on.
- **"Kazoo, stop"** is a panic. Nothing can be brought back: the Stop sign then says "Nothing is playing", and "Kazoo, come back" answers "✓ Stopped". **(tried)**

**Change:** two ideas only. **Stop** pauses and can carry on, whether by sign, voice or button. **Panic** kills everything.

### The same setting lives in two places, with different names

| Setting | Places |
|---|---|
| When changes land | Top bar "Right away", Settings "Chord changes land". The top bar offers two choices, Settings three. |
| Tempo | Top bar "tap", Settings "App's own tempo" |
| Listening | Top bar "Kazoo: listening", Settings "Listen for Kazoo" |
| Sign set | Train "Vocabulary", top of Settings |
| How easily signs fire | Settings "Sign sensitivity" (higher = easier), Kazoo "strictness" (higher = harder). Kazoo's answer uses a number that isn't on the screen, going the opposite way. |

**Change:** one home and one name for each, and Kazoo uses the same words as the screen.

### Settings asks the player to think like the developer

- The first thing in Settings is vocabulary management, which most people need rarely. A new user sees "Main ★ Main".
- "200 ms", "3 palms/s", "CC 20" and "MIDI channel 16" mean nothing to a drummer.
- Connecting Logic takes up to three separate settings: where MIDI goes, whose clock to follow, and muting the browser sound. Forget the last one and every note plays twice, once in Logic and once in the browser.
- Settings says any setting can be changed by asking Kazoo. It can't: the MIDI connections, AI key, AI model and on-device speech are out of reach. Of the 11 settings Kazoo can change, only four have built-in wording (7th chords, metronome, when chords land, chord signs in a loop). The other seven need the OpenRouter key.

### Training shows everything at once

One open sign shows seven menus, of which only one or two are ever in use. "Synonym", "movement", "shape", "samples", "takes" and "ways" all describe recordings. Delete, Clear and ✕ appear within a few lines of each other.

**Change:** two steps. First pick the kind (Chord, Drone, Loop, Rhythm, Stop, Scene), then see only that kind's choices. Keep the paired Chord and Quality menus as they are. Put extra shapes and movements under "More ways to make this sign".

### Smaller ones

- "Kazoo: listening" is bright red, the loudest thing in the top bar, and looks more like an alarm than Panic does. It looks like a leftover style from the old chat panel.
- The blue "Running" button can't be pressed. It is a status dressed as a button.
- The beat display always has four dots, but 3/4 uses three and 6/8 and 5/8 use two.
- After a key change, the held chord keeps sounding, but its label uses the new key: G shows as "IV in E major". **(tried)**
- In a minor key, the "pop" loop in the sign menu is still the major version (I V vi IV), while asking Kazoo for it gives the minor one.
- Settings changes are announced as "metronome: false → true". "Metronome on" is enough.

## 3. A simpler Settings

About 18 settings today. The proposal leaves **five** in plain view.

**Everyday**
1. Signs fire: strict to relaxed
2. 7th chords
3. Metronome
4. Raising my hand controls…
5. Tilting my hand controls…

**Set up once**
- **Sound comes from:** This computer / Logic. One choice sets the MIDI output, the clock and the muting.
- **Kazoo:** AI key, and speech on this computer.

**Fix a problem** (named by symptom, not number)
- "Signs fire while I drum" and "My signs get missed" each adjust the right values, showing what changed, with undo.
- The exact numbers, knob sensitivity, loop behaviour and AI model sit below, collapsed.

**Moved out of Settings**
- Key, time signature, tempo, when changes land and listening live only in the top bar.
- Sign sets go to Train, shown only when there is more than one, with a small "New set" link.
- Kept parts go next to "Ask Kazoo".

This drops "next beat" as a timing choice, unless someone uses it.

## 4. Suggested order

1. **Fix the five misbehaviours** in section 1. Small, and two of them affect stopping the music.
2. **Build the performance view.** The biggest gain for someone playing.
3. **Simplify Settings and the words**, on screen and in Kazoo together, so they match from then on.
4. **Give Kazoo built-in wording for the seven settings** that need the AI today, using the new names.
5. **Two-step sign editor.** Built on the `sign-editor` branch (Dec 29), as proposed under "Training shows everything at once". Two additions: a seventh kind, Volume (one step louder or quieter), because the palm-down cue needs something to do; and sections saved with Kazoo are listed under Scene.

Before step 2, a short session at the kit would settle how large the text must be and whether the drummer looks at the screen at all. A test for that is at the end of [ux-research.md](ux-research.md).

## What works and should stay

- Player-made signs, and one trigger per showing.
- The microphone question: one sentence, asked once, with a clear "Not now".
- Kazoo's undo, and showing the old and new value.
- The plain-language check after recording a movement. Held signs should get the same.
- Camera errors that say what's wrong and reconnect by themselves.
- The Chord and Quality pair.
