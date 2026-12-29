# Drum triggers and following the tempo

Status: built on the `drum-triggers` branch, 2026-12-29. Everything is off until you turn it on.
Tested with generated sounds, recorded drum and clap samples, and recordings of real drummers'
timing, but not yet with a real microphone in a real room. Claps and table taps at the laptop are
enough to try it; no kit or sticks needed.

It covers A9 and F3 in [feature-ideas.md](feature-ideas.md), and the "follow him" option in
[logic-integration.md](../integrations/logic-integration.md#4-tempo-with-a-live-drummer).

## What it does

| Setting | What happens | Extra thought while playing |
|---|---|---|
| **Follow my tempo** (Settings, Your drums) | With nothing playing, four even hits count the band in: they are beats 1 to 4. While music plays, it speeds up and slows down with you. Stop playing and the tempo stays | None |
| **Hits play things** (Settings or Train) | A hit you taught, or a pad on a MIDI kit, does what a sign can do. New: **Next section** goes through your saved sections in order | One hit you choose |
| **Signs count only above a line** (Settings, Fix a problem) | Hands below a dashed line are ignored, so strokes can't set off signs | Raise the hand a little higher |

The microphone's sound stays on the computer and is never recorded. A taught hit is saved as 13
numbers that describe it.

## Try it with your hands

1. Turn on **Follow my tempo**, press **Start camera + sound**, allow the microphone, and stay quiet
   for the sound check (about three seconds of drum taps).
2. Clap four times, evenly. The top bar says "following you" and shows your tempo. Turn on the congas
   in Play, keep clapping, and slowly speed up.
3. In **Train**, under **Drum hits**: tick the box, press **+ New hit**, choose what it plays, press
   **Teach the sound** and knock on the table eight times. Then switch to **Play** and knock.
4. If you also clap the beat, use a different sound for the hit (a knock, not a clap), or
   choose **two quick hits**.

Headphones make everything more reliable. Do the **Sound check** again after changing the volume a lot.

## Choices made

| Question | Choice | Why |
|---|---|---|
| What starts the tempo? | The tempo already set, or a four-beat count-in | A tracker that knows roughly where it starts is far more reliable than one that guesses |
| May the beat jump? | Never while music plays. The clock only runs up to 12% faster or slower for a moment | A skipped beat is worse than a late one |
| Half or double time? | Never chosen by the app; only tempos within about a fifth of the current one | The commonest mistake of beat trackers |
| Playing behind the beat? | Up to 30 ms is learned as feel and left alone | Otherwise band and drummer drag each other slower |
| Does a taught hit also count for the tempo? | Not when it sets something off | A cue may fall anywhere |
| What does a new hit do? | Next section | The example this started from |
| Speech? | Hits are ignored while Kazoo is taking a request | Consonants sound like taps |
| Which microphone? | The computer's default one | Choosing one belongs to the `kazoo-hearing` branch; the two should share it later |
| Panic from a pad or foot switch? | Not here | `gig-ready` does that |
| While Logic plays? | Its tempo wins, and following pauses | Logic can't follow an outside clock |

## How it works

1. **Hearing hits** (`core/drummer/hitDetector.ts`). The microphone is split into six bands. A hit is a
   jump of 9 dB in at least two of them. It is listened to for 30 ms, to tell what it is. The
   browser's echo and noise removal are off, because they are made for speech and swallow drums.
2. **Leaving out the app's own sound** (`echo.ts`). The app knows what it is playing. The sound check
   measures how loud and how late the microphone hears that, per band; after it, only what is
   clearly louder than expected counts. If the speakers are turned up later, or a busy computer lets
   the sound slip, the detector notices that the "hit" has exactly the shape of the app's own sound and
   adjusts. When Logic makes the sound the app can't listen in, so only hits louder than Logic
   count: use headphones.
3. **Telling hits apart** (`triggers.ts`). Like signs: a hit counts when it is close to your examples and
   clearly closer to them than to anything else, including **Record normal playing**.
4. **The beat** (`beatBelief.ts`, `tempoFollower.ts`). Every combination of tempo and place in the beat gets a
   probability. Each hit raises the ones where it falls on a beat, halfway, or on a 16th or triplet.
   The clock is then steered to the likeliest.

The delay from sending a note to hearing it back is measured by the sound check too, so a clap that sounds in
time to you counts as in time.

## Why not something else

| Option | Why not |
|---|---|
| Neural beat trackers: [BeatNet](https://arxiv.org/pdf/2108.03576), [Beat This! Live](https://arxiv.org/pdf/2611.34277) (Nov 2026, the most accurate live one found: 86% on mixed music) | They guess the beat of whole songs. The app would hear itself in the mix, the authors say theirs is not yet a real-time implementation, and it would mean running a neural network next to hand tracking. Worth another look if following turns out too weak |
| [B-Keeper](https://www.nime.org/proceedings/2007/nime2007_234.pdf), made for live drummers | The model for this: start from a known tempo and trust hits near expected beats. Its rules were tried first; the probability version did better on the recordings below |
| [@audio/beat](https://github.com/audiojs/beat-detection) | Works on whole recordings, not live |
| Chrome's echo cancellation, which can now [remove all of the computer's own sound](https://groups.google.com/a/chromium.org/g/blink-dev/c/x5nfoaUAUWY) | Made for calls. It may dull hits that land together with the app's, which are the ones on the beat. Not tried |
| [Hard real-time onset detection](https://iris.unitn.it/retrieve/e3835195-2e2d-72ef-e053-3705fe0ad821/HARD%20REAL-TIME%20ONSET%20DETECTION%20OF%20PERCUSSIVE%20SOUNDS.pdf) in 12 to 18 ms | Good for playing sounds from hits. Our actions can take 30 ms, and use the time to tell hits apart |

No library was added, so there is no new licence. No recording is in the repo.

## What was measured

**Tempo**, on every second 4/4 performance of 12 bars or more (173) in the
[Groove MIDI Dataset](https://magenta.tensorflow.org/datasets/groove) (Google Magenta, CC BY 4.0; used for testing, not included).
They were played to a click, so the true beat is known. "Together" is within 70 ms, under half a 16th at 100 BPM.
`npm run check-tempo` repeats this.

| | Together on | Together nearly all the time (90%+) |
|---|---|---|
| Right tempo at the start | 90% of beats | 79% of performances |
| Starts 4% too slow | 89% | 80% |
| Tempo swings 3% up and down | 87% | 74% |
| Tempo swings 6% up and down | 78% | 60% |

The constants were tuned on part of the same recordings, so expect somewhat less elsewhere. The hits came from
MIDI, not a microphone. Among the misses looked at were 6/8 feels played in 4/4 (bembe, chacarera), songo and fast jazz.

**Hits**, with drum-machine and clap samples in a simulated room: hits were found in all but one of
40 or so samples (an open hi-hat ringing into the next hit was mostly missed), and taught sounds were recognized
every time. A taught rim also went off on one of four snare samples, a kick-and-snare sample and a hand drum,
which is what **Record normal playing** is for.

**In the browser** (Chromium, with a stand-in microphone that hears the app through simulated speakers): claps count
in and are followed; ten seconds of congas, shaker, bass, arpeggio, a chord and the metronome set nothing off.

## Known limits, and what to look at next

- Real rooms, laptop microphones and loud kits are untested. **Hit sensitivity** (Exact numbers) is the first thing to turn.
- If you join in on the "and" while music plays, it stays on the "and". Stop the music and count in.
- A sudden change of more than about a fifth isn't followed. Pause, and count in again.
- In 5/8 and 7/8 there is no count-in, because the beats are uneven; following works from the tempo set.
- Kazoo can turn all three settings on and off, but can't teach hits or say "next section" yet.
- The [user manual](../user-manual/README.md) gets its pages in the weekly batch.
