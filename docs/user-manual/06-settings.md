# 6. Settings

[← Manual contents](README.md)

Open ⚙ **Settings** at the top right. Changes take effect at once and are remembered in this browser. You can also change almost all of them by asking Kazoo ("hold time 300", "tilting my hand controls space"), without the AI key.

The defaults are a good start. Change things in rehearsal, not mid-gig.

![The Settings panel: everyday settings first, then the ones you set up once, then Fix a problem](images/11-settings.png)

## Everyday

| Setting | What it does | Default |
|---|---|---|
| **Signs fire** | How close to your recording a hand must be, from **strict** (50%) to **relaxed** (160%). Slide towards relaxed if signs are missed, towards strict if they fire while you're just playing. A missed sign you just repeat; a wrong chord everyone hears. | 100% |
| **Use both hands for signs** | Off: only the hand closest to the camera counts. On: a sign can take both hands. | Off |
| **7th chords** | Chords get a seventh (Dmaj7 instead of D). Jazzier, fuller. | Off |
| **Metronome** | A click on every beat, from this computer. | Off |
| **Swing** | How late the second half of each beat comes, from straight (0%) to triplets (100%). For drums, bass and riffs in 4/4, 3/4 and 5/4. | 0% |
| **Raising my hand controls** | What your hand's height turns while you hold a chord sign: a knob, the newest layer's loudness, or nothing | Intensity |
| **Tilting my hand controls** | The same, for tilting | Brightness |

## Set up once

| Setting | What it does | Default |
|---|---|---|
| **I play** | Your instrument. Training asks for each sign with it in your hands; with "No instrument" those steps are left out. Signs you've already taught keep working. | Drums |
| **Sound comes from** | **This computer**, or **Logic**. See [Playing through Logic Pro](05-logic.md). | This computer |
| **Kazoo's AI key (OpenRouter)** | Optional. Lets Kazoo understand your own wording and write new parts. See [Kazoo](04-kazoo.md#setting-up-the-ai-optional). | Empty |
| **Recognize speech on this computer** | Only shown if your browser can do it. No audio leaves the computer, and it works offline, after a one-time download of about 60 MB. If "Kazoo, stop" feels slow, turn it off. | Off |

## Fix a problem

Two buttons for the two usual complaints: **Signs fire while I play** and **My signs get missed**. Each press takes one small step (a closer or looser match, and a longer or shorter hold), tells you what changed, and offers **Undo**. See also [When something goes wrong](07-troubleshooting.md).

## Exact numbers

Folded away at the bottom, because most players never need them.

![Exact numbers, opened, with the separate sound settings under them](images/12-settings-bottom.png)

| Setting | What it does | Default |
|---|---|---|
| **Hold before a sign counts** | How long a sign must be held, in milliseconds. Longer = fewer accidents, slightly slower. | 200 ms |
| **Ignore hands moving faster than** | Hands moving faster than this (in palm-lengths per second) aren't read as held signs, so drumming passes through. Lower it if strokes trigger signs. | 3 |
| **Knob sensitivity** | How far the knobs move for a given hand movement (0.5 to 2) | 1 |
| **A chord sign during a loop** | Whether a chord sign ends the loop, joins the end of it, or replaces the chord playing now | Takes over |
| **AI model** | The AI Kazoo uses: Claude Haiku (fast, cheapest) or Claude Sonnet (smarter, about 20 times the cost) | Haiku |

**Sound, one by one** has the three settings that "Sound comes from" sets together: **Send MIDI to**, **Follow the clock from** and **Mute browser sound**. Use them only for an unusual combination.

## In the top bar instead

Key, time signature, tempo, **Right away / Next bar** and Kazoo's listening light are at the top of the screen, not in Settings. See [the screen at a glance](01-setup.md#the-screen-at-a-glance). Sign sets are in Train, under [Manage sets](02-training.md#sign-sets).

Next: [When something goes wrong →](07-troubleshooting.md)
