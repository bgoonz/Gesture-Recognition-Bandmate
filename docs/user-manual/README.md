# Bandmate user manual

> **Note:** This manual describes the earlier version (the removed plain-JavaScript test page) and is due an update for the React app in `app/`.

Bandmate is a bandmate you conduct with your hands. You hold up a hand sign while you drum, and it answers with a chord, a drone, a rhythm, or a change in the sound. You teach it the signs yourself, so it speaks your language, not ours.

This manual is for the person playing it. It doesn't assume you read code.

> **Which version is this?** The screenshots and steps match the app in `app/` (the React version) as of **21 December 2026**. The older test page in `tools/gesture-test` still works but isn't covered here. The manual is refreshed once a week, see [Keeping this manual up to date](MAINTAINING.md).

![Bandmate in Play mode: the video with the chord display on the left, your signs and Kazoo on the right](images/06-play.png)

## The one-minute version

1. Open Bandmate in **Chrome or Edge** and press **Start camera + sound**.
2. In **① Train**, record **Just playing** first: 30 seconds of you drumming normally. From then on, ordinary drumming never sets anything off.
3. Press **+ New sign**, give it a name, pick what it plays, press **Record**, and follow the prompts on the video.
4. Switch to **② Play**. Hold a sign up for a moment: you get a green check and the music changes. Keep drumming with the other hand.
5. While a chord sign is up, **raise or lower** your hand and **tilt** it to turn two sound knobs.
6. Stuck? Press **Esc** (or the red **Panic** button). Everything stops.

## Chapters

| | Chapter | What's in it |
|---|---|---|
| 1 | [Setting up](01-setup.md) | What you need, opening the app, where to put the camera |
| 2 | [Teaching your signs](02-training.md) | Just playing, new signs, synonyms, testing a sign, vocabularies, moving signs to another computer |
| 3 | [Playing](03-playing.md) | Showing signs, chords and drones, the knobs, rhythms, the cheat sheet, keyboard keys |
| 4 | [Kazoo, the AI bandmate](04-kazoo.md) | Talking or typing to change the music and the settings |
| 5 | [Playing through Logic Pro](05-logic.md) | Getting real studio sounds from Logic on the Mac |
| 6 | [Settings](06-settings.md) | Every setting, in plain words |
| 7 | [When something goes wrong](07-troubleshooting.md) | Camera, sound, signs that won't fire or fire by accident |

## The idea behind it

You're playing drums while you use this, so during a performance it should ask almost nothing of you: one sign, one result, no menus. All the fiddly work (teaching signs, choosing sounds, setting up Logic) happens before the gig, in training and setup. If something in Play mode ever makes you think too hard, that's a bug worth telling us about.
