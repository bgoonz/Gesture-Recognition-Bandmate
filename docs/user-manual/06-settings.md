# 6. Settings

[← Manual contents](README.md)

Open ⚙ **Settings** at the top right. Changes take effect at once and are remembered in this browser. You can also change most of them by asking Kazoo ("shorter hold time", "make tilt control space").

The defaults are a good start. Change things in rehearsal, not mid-gig.

![The Settings panel](images/11-settings.png)

## Vocabularies

Your hand-sign languages: which one is **★ Main** (opens at start), which is in use, and buttons to Use, Make Main, Rename, Delete, add a new one or copy the current one. See [Teaching your signs](02-training.md#vocabularies).

## Hand signs

| Setting | What it does | Default |
|---|---|---|
| **Sign sensitivity** | How close to your recording a hand must be, from **strict** (50%) to **relaxed** (160%). Slide towards relaxed if signs are missed, towards strict if they fire while you're just playing. A missed sign you just repeat; a wrong chord everyone hears. | 100% |

## Sound and timing

| Setting | What it does | Default |
|---|---|---|
| **7th chords** | Chords get a seventh (Dmaj7 instead of D). Jazzier, fuller. | Off |
| **Chord changes land** | **Right away**, on the **next beat**, or on the **next bar**. "Next bar" keeps changes tidy but you have to sign a little early. | Right away |
| **App's own tempo (BPM)** | Speed of the rhythms and beat dots when Logic isn't driving the tempo. Tapping the tempo (T) sets this too. | 90 |
| **Metronome click** | A click on every beat, from the browser. | Off |
| **Mute browser sound** | Silences Bandmate's own sounds. Turn on when Logic makes the sound. | Off |

## Knobs (while holding a chord sign)

| Setting | What it does | Default |
|---|---|---|
| **Raising / lowering controls** | Which knob your hand's height turns, or nothing | Intensity |
| **Tilting controls** | Which knob tilting turns, or nothing | Brightness |
| **Knob sensitivity** | How far the knob moves for a given hand movement (0.5 to 2) | 1 |

## Recognition

These are the ones to reach for when signs misbehave. See also [When something goes wrong](07-troubleshooting.md).

| Setting | What it does | Default |
|---|---|---|
| **Hold before a sign counts** | How long a sign must be held, in milliseconds. Longer = fewer accidents, slightly slower. | 200 ms |
| **Ignore hands moving faster than** | Hands moving faster than this (in palm-lengths per second) are ignored, so drumming passes through. Lower it if strokes trigger signs. | 3 |

## MIDI and Logic Pro

| Setting | What it does | Default |
|---|---|---|
| **Send MIDI to** | "nothing" plays only the browser sounds. Pick **IAC Driver Bandmate** to drive Logic. | nothing |
| **Follow the DAW's clock from** | Where Logic's tempo comes in. *auto* picks a port named "Bandmate Clock". | auto |

The line under them says whether Bandmate is following Logic right now. See [Playing through Logic Pro](05-logic.md).

## AI bandmate (Kazoo)

Your OpenRouter key and the AI model. See [Kazoo](04-kazoo.md#setting-up-the-ai-optional).

Next: [When something goes wrong →](07-troubleshooting.md)
