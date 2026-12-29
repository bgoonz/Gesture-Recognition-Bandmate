# Usability and discoverability research

Dec 21, 2026. Research only: nothing here is built or decided yet.

**Built since (branch `easier-training`, Dec 29, 2026):** items 2, 3 and 7. How each open choice was settled:

- One sign is recorded before "Just playing". The first run can't reach Play until both are done, unless it is skipped.
- The countdown before "Just playing" is 10 seconds with an instrument, and 4 with "No instrument".
- Steps wait for a hand and pause without one. A single move is never paused halfway, because it can't be continued.
- Prompts are spoken only with a voice that is on this computer, since online voices would send sign names away. Without one, there are only beeps. Settings, "Recording prompts", changes this.
- A sign with only its first step recorded counts as Weak.
- Not built: a check after recording a modifier (it keeps its written advice), and the warning about having more than nine signs.

> **Dec 29:** items 9 (undo and backups), 12 (plainer words) and 13 (cheat sheet) are built on the `sign-editor` branch. From the word list, "Just playing" and the hold time in ms stay as they are: the first can be renamed by clicking it, and Kazoo uses the second.

**Rule used to judge everything:** in Play, the drummer should have to look, think and remember as little as possible. Train and Settings may ask for more if that makes Play simpler.

**What was reviewed:** the manual's screenshots, the manual's text, and the code in `app/src`, including the always-listening Kazoo work that was still uncommitted on Dec 21. The screenshots are older than that Kazoo work. No one was watched using the app, so the problems below come from inspection. The last section describes a short test with the drummer to check them.

## Short version

The core interaction is sound: signs the player invents, a short hold, one trigger per showing, a check mark, knobs that never jump, and music that fades if the camera dies. The usability problems are around it:

1. **Play looks like a control panel.** The information a drummer needs is the smallest thing on the screen, next to a MIDI log they never need.
2. **The first run asks for work before it gives any music.** You record 30 seconds of "not signing" before hearing anything.
3. **Training assumes you are at the computer**, but you have to be at the drums.
4. **The app says "I saw a sign", but not clearly "this is what I did".**
5. **Some important problems appear in 12px text**, such as losing the connection to Logic.

If only three things get built, build **1, 2 and 3** in the list below.

## Recommendations in priority order

Size is relative: S = a small change to one or two components, M = a new view or flow, L = a larger piece with new logic.

| # | Recommendation | Where | Size |
|---|---|---|---|
| **P0: do first** | | | |
| 1 | A real performance view: huge chord, next change, what's on, and nothing else | Play | M |
| 2 | First run that reaches a sound with one sign, then asks for "Just playing" | First run | M |
| 3 | Hands-free recording from the drum stool | Train | M |
| 4 | Say what happened, not only that something was recognized | Play | S |
| 5 | Show serious problems where the player is looking | Play | S |
| 6 | Say that the microphone is about to be used, and where the audio goes | First run | S |
| **P1: next** | | | |
| 7 | Check each sign right after recording it, with sound | Train | M |
| 8 | Soundcheck: one screen that says "ready" or what to fix | Before Play | M |
| 9 | Undo for deletes, and automatic backups | Train | M |
| 10 | Make Kazoo's commands discoverable | Everywhere | S |
| 11 | Split Settings into everyday and advanced | Settings | S |
| **P2: polish** | | | |
| 12 | Plainer words | Everywhere | S |
| 13 | Cheat sheet that groups by meaning and can be printed | Play / Train | S |
| 14 | Accessibility basics | Everywhere | S |

---

### 1. A real performance view

**Now:** Play shows the camera, a sign table with MIDI channel numbers, 7 chord buttons, 4 rhythm buttons, instructions, a cheat sheet and a scrolling MIDI log. Key, tempo, Settings and the Train switch stay in the top bar. The chord name is 46px, the "next" text 15px, and the beat dots 12px across.

**Why it matters:** human-factors guidance puts comfortable character height at about 20 to 22 arcminutes ([handbook chapter](https://www.taylorfrancis.com/books/e/9781315098128/chapters/10.1201/b22361-52)). Worked out for a laptop with about 0.2 mm per CSS pixel:

| Distance from screen | Smallest comfortable font size | Today's chord (46px) | Today's "next" (15px) |
|---|---|---|---|
| 1.5 m | about 62px | too small | about a quarter of the size needed |
| 2 m | about 83px | too small | about a fifth of the size needed |

That is the minimum for reading comfortably. A glance in the middle of a fill needs more. (This is our own arithmetic. Check it on the drummer's real screen.)

**What others do:** Apple's MainStage separates building from performing. Its Perform mode opens full screen by default so that the controls are [as large as possible for maximum readability](https://support.apple.com/en-am/guide/mainstage/mstgc8b67977/mac). Loop pedals go further and reduce state to one color: the Roland GX-1 uses [red for recording, orange for overdubbing, green for playback](https://static.roland.com/manuals/gx-1_reference/en-US/353627659357282187.html).

**Do this:**
- When Play is running, show only: the current chord (start at about 160px), the next change, which parts are on, the beat, and a small camera picture so the player can see they're in frame.
- Offer full screen, and also a layout that works in half a window, because the app has to stay visible next to Logic.
- Move the sign table, buttons and MIDI log behind one "Details" control. They are useful for setup and for playing without a camera.
- Keep Panic visible. Move the key and tempo controls out of the way, but still show their values.
- Show the knob meters only while a hand is steering them.
- Give each part (drone, shaker, congas, bass, arpeggio) a fixed place that lights up when it's on. A fixed place can be learned; a line of text like "IV in D major · congas" has to be read.

### 2. First run: a sound first, then the rest

**Now:** the first screen shows the whole app. After Start, the app selects "Just playing", which takes 30 seconds behind the kit and makes no sound. Then the player makes a sign (called "Sign 1"), picks an action from a menu, and records about 24 seconds in four steps. Signs make no sound in Train, so the first music comes only after switching to Play.

**Why it matters:** in a Nielsen Norman Group test with 70 people and four phone apps, people who read an introductory tutorial did no better than people who skipped it (91% against 94% task success) and [found the tasks harder](https://www.nngroup.com/articles/mobile-tutorials/). So don't add a tour. Make the first real task the introduction. NN/g also advises using empty screens to give [a direct path into the key task](https://nngroup.com/articles/empty-state-interface-design).

**Do this:** replace the empty first screen with one step at a time, with the rest of the app hidden:

1. "Let's teach Bandmate one sign." One button, which starts the camera and sound.
2. "Hold up any hand shape you like." Record only the steady step.
3. "That's now the D chord. Drop your hand, then show it again." **The chord plays.**
4. "Now teach it what drumming looks like, so it stays quiet when it should." Record Just playing.
5. "Add another sign" or "Play".

The tilt, height and with-a-stick steps can come later as "make this sign stronger". This keeps Bryan's rule that there are no built-in signs. That rule has research behind it: people remembered gestures they made up themselves better than ones designed for them, with [up to a 24% difference in recall](https://research-portal.st-andrews.ac.uk/en/publications/memorability-of-pre-designed-and-user-defined-gesture-sets/).

**Trade-off:** this moves "Just playing" from first to second. It should still be required before the first Play session, or drumming will set off the new sign.

### 3. Hands-free recording from the drum stool

**Now:** you press Record with a mouse, then have 4 seconds to get behind the kit for Just playing, or 3 seconds for a sign. Prompts are text on the video at 14 to 22px. Skip and Cancel need the keyboard or mouse. "No hand in view!" is 12px, and nothing stops the recording if there is no hand.

**Why it matters:** the samples should come from the real position, light and distance. The current flow nudges people to record at the desk instead.

**Do this:**
- Start when the app has seen a hand in view and steady, not on a fixed timer. For Just playing, use a longer countdown (10 seconds or more).
- Add sound: count-in clicks, a tone at the start and end of each step, and ideally a spoken prompt ("now tilt it"). The player's eyes may be on the kit.
- Pause the step's timer while no hand is visible, and say so in large text.
- Make recording prompts readable from the same distance as the performance view.
- Offer "record the next sign" at the end, so a whole set can be taught in one sitting.

### 4. Say what happened

**Now:** every sign gives the same green check mark for 0.65 seconds. The drone and the rhythms are on/off switches, so the same sign and the same check mark can mean "congas in" or "congas out". Rhythms change on the next bar, so for a moment there's a check mark but no change in the sound.

**Why it matters:** Norman and Nielsen's critique of gesture interfaces names [visibility, feedback and discoverability](https://interactions.acm.org/archive/view/september-october-2010/gestural-interfaces1) among the basics they tend to lose. Logic already solves the waiting problem: in Live Loops, [queued cells flash](https://support.apple.com/guide/logicpro-ipad/lpip7318102a/ipados) until they start. The drummer uses Logic, so this will be familiar.

**Do this:**
- Next to the check mark, show the result in two or three large words: "Congas in", "Drone off", "G".
- While a change waits for the bar, flash that part's light on the beat. Make it solid when the change lands.
- Keep the check mark small, as Bryan decided. This adds the meaning, not more flash.
- Later, offer an optional quiet sound in the player's in-ears. Bryan has said no to a click on every sign, so keep it off by default. MiMU's gloves show the value of a cue you don't have to look at: they can [vibrate when a posture is recognized](https://mimugloves.com/documentation/mimu-gloves-overview).

### 5. Show serious problems where the player is looking

**Now:** camera problems get a clear box over the video, with a reason, a fix and automatic retry. That is good, and the pattern should be reused. But losing the MIDI connection to Logic, a failed MIDI send and a failed save go to a 12px status line under the video. A hidden window shows a 13px note, on the window nobody can see.

**Do this:** sort every message into three levels.

| Level | Example | In Play |
|---|---|---|
| The music is affected | Camera lost, Logic disconnected | Large, a few words, stays until fixed: "Camera lost. Reconnecting." |
| It can wait | Signs couldn't be saved, Kazoo's mic is blocked | A small steady icon; details after the song |
| Just information | "Running. Camera 1280×720" | Not shown |

- Put the fix-it instructions in the longer version of the message, for when the player stops.
- Say when it's working again ("Camera back"), and that the chord needs to be shown again, because the music was faded out.
- The camera-blocked box is see-through, so the first-screen text shows behind it. Give it a solid background.

### 6. Be clear about the microphone

**Now, in the uncommitted Kazoo work:** listening is on by default and begins with "Start camera + sound". The browser's speech service sends microphone audio to Google or Microsoft the whole time. The button doesn't mention the microphone, and the first screen says "Everything runs on this computer; the camera image never leaves the page." The explanation is only in Settings.

**Why it matters:** the camera half of that sentence is true, but someone will reasonably read it as covering the microphone too. An unexplained second permission prompt is also easy to refuse, and a refusal is hard to undo.

**Do this:** ask separately, the first time, in one sentence: "Want to talk to Kazoo? Your browser sends what the mic hears to Google (Chrome) or Microsoft (Edge)." Offer Yes and Not now. Change the first-screen text to mention it. Once the planned on-device wake word exists, this step can get simpler.

---

### 7. Check each sign right after recording it

**Now:** after recording, the count goes up ("40 samples"). To learn whether the sign works, you hold it up and read a small label such as "closest: Peace, distance 0.31 / limit 0.42". The number of samples doesn't tell you whether the sign is good.

**Do this:**
- End every recording with "Now show it to me", and play the real sound when it's recognized.
- Compare the new sign with the others, and with Just playing. If two are close, say so while it's cheap to fix: "This looks a lot like Peace. Try spreading your fingers." MiMU's guide gives the same advice by eye: [if you can't tell two postures apart, the algorithm probably can't either](https://mimugloves.com/documentation/postures/).
- Replace the sample count with a word: Strong, Weak, or Clashes with Peace. Keep the numbers under Details.
- When a sign isn't recognized, show the taught hand outline beside the live one, so the player can see the difference. Showing people what to do *while* they do it works better than a help page: OctoPocus users learned gestures faster than with [a conventional help menu](https://www.lri.fr/~mbl/FundHCI/papers/Octopocus-UIST2008.pdf), and a version for gestures in the air was [14% more accurate](https://hal.archives-ouvertes.fr/hal-03317991/file/OctoPocus%20in%20VR.pdf).
- Suggest keeping the set small. MiMU stops at [nine postures per hand](https://mimugloves.com/documentation/postures/) because recognition gets worse beyond that. That's their sensor, not ours, but it's a sensible point to start warning.

### 8. Soundcheck

*Built on the branch `gig-ready`: see [Gig ready](../guides/gig-ready.md).*

**Now:** readiness is spread over the Start button, the status line, the tempo button ("DAW"), Settings and the MIDI log.

**Do this:** one screen, opened before a gig, with a tick or a fix for each line: camera and light, each sign shown once, sound (a test chord), Logic connected, Logic's tempo arriving, signs backed up. When everything passes, one large **Play** button opens the performance view. This moves the checking out of the performance.

### 9. Undo and backups

**Now:** deleting is protected by browser pop-ups. "Clear all" can't be undone and sits right beside "Load file". Signs live only in this browser, and the manual asks the player to remember to save a file before a gig.

**Do this:**
- Delete straight away and offer "Undo" for a while. NN/g's advice is to [offer undo where possible](https://www.nngroup.com/articles/user-mistakes/) and to save confirmation for [serious actions that can't be reversed](https://www.nngroup.com/articles/confirmation-dialog/).
- Move "Clear all" [away from the harmless buttons](https://www.nngroup.com/articles/proximity-consequential-options/).
- Keep the last few versions of the signs automatically, and offer "Restore". Remind the player to save a file after a big training session.
- Avoid browser pop-ups in general. They freeze the page while open, and that can hold up any music playing at the time.

### 10. Make Kazoo's commands discoverable

**Now:** with the chat panel removed, the only examples of what to say are in the manual, Settings and a tooltip. A voice interface has nothing to look at, so people don't know what it can do.

**Do this:**
- In Train and Soundcheck, show three or four example phrases that fit the situation ("Kazoo, bring in the congas"). In Play, show none.
- When Kazoo doesn't understand, have the caption offer the nearest thing it can do.
- After a settings change by voice, say the old and new values, and support "Kazoo, undo that".
- Captions last 3.5 seconds at 16px. Use the performance view's text size.
- Keep a typed way to ask, outside Play, for noisy rooms and for people who haven't allowed the mic.

### 11. Everyday and advanced settings

**Now:** one long drawer mixes daily choices (7th chords, when changes land) with tuning values (palms per second, strictness, MIDI ports, AI model).

**Do this:** putting rarely used options on a second screen makes an app [easier to learn and less error-prone](https://ixdf.org/encyclopedia/progressive_disclosure.html).
- **Everyday:** when changes land, 7th chords, what height and tilt control, Kazoo on/off.
- **Setup:** Logic connection, sound, OpenRouter key.
- **Advanced:** hold time, strictness, motion limit, knob sensitivity, AI model, MIDI log.
- Better still, let people fix recognition by symptom instead of by number: "It fires when I drum" and "It misses my signs" can each lead to the right recording or adjust the right value.
- Move vocabularies to the bottom, or show them only when there's more than one. The manual already advises having just one.

### 12. Plainer words

| Now | Suggested |
|---|---|
| Vocabulary | Sign set |
| Main ★ Main | My signs (default) |
| + synonym | + Another shape for this |
| Just playing: "record first!" | Drumming (ignored): "Not taught yet" |
| Strictness | How sure it must be |
| Hold before a sign counts: 200 ms | How long to hold a sign: Short / Medium / Long |
| Running | Camera on (or remove it: a disabled button isn't a status) |
| DAW | Logic |
| MIDI out: ch1+2+3 | Under Details only |

Use one word for each idea in the app, the manual and Kazoo's answers.

### 13. Cheat sheet

It's a good feature, because it uses the player's own hand shapes. Two changes: put both shapes of a sign in one card (Peace currently appears twice), and show the chord name in the current key beside the numeral ("IV, G"). A large-print version to tape to a stand would mean nothing has to be opened during a song.

### 14. Accessibility basics

- Don't rely on color alone. "On" and "waiting" should also differ by shape or movement.
- Respect the system's reduced-motion setting.
- Make touch targets large. Several buttons are about 24px high, and the player may be holding sticks.
- Check contrast in the dark theme under stage light and in daylight.

## What to keep

- Player-made signs only, with either hand.
- One trigger per showing, and a missed sign rather than a wrong chord.
- Knobs that stay put and move from where they are.
- Camera errors that give a cause and a fix, and reconnect by themselves.
- The hand outline on the video.
- Keys and buttons as a fallback for everything.

## How to check this with the drummer

One session of about 45 minutes, on their computer, at their kit. Don't explain anything first. Write down where they hesitate.

| Task | Good result |
|---|---|
| Open the app and get one sign to make a sound | Under 2 minutes, no help |
| Teach two more signs from the drum stool | Never has to get up during a recording |
| Play a groove for 2 minutes without signing | No accidental triggers |
| Change chords 10 times while playing | At least 9 land the first time |
| Glance at the screen while playing and say the chord, the next change and what's on | Right every time, from the stool |
| Unplug the camera mid-song | Can say what's wrong and knows whether to act |
| The next day: show every sign from memory | All of them, without the cheat sheet |

These targets are proposals, not published benchmarks. Run the test once before building the P0 items, as a baseline, and again after.

## Choices that depend on Bryan and the drummer

- How far away is the screen, and is it a laptop, tablet or separate monitor? This sets the text sizes in item 1.
- Does the drummer look at the screen while playing at all, or need to know by ear?
- Does the player see Logic during a performance, or only Bandmate?
- Is it fine to record one sign before "Just playing" (item 2)?
- Should Kazoo be off until someone turns it on (item 6)?

## Limits of this research

- Most sources were read as search excerpts and abstracts, not in full. The MiMU postures page was read in full.
- No study was found on drummers glancing at screens, so item 1 rests on general legibility guidance and on how stage products are built.
- The tutorial study was on phone apps, and the OctoPocus studies were on drawn or VR gestures, not hand shapes shown to a camera.
- Searches turned up nothing usable on the display design of the Boss RC-505 or Loopy Pro, so they aren't cited.
