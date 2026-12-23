# Small-model jam partner

Written December 23, 2026. Desk research only: nothing here has been run or heard by us yet.

**Question:** can a small model, running on our own computer or a rented GPU, listen to the drummer and play along?

## Short answer

Yes, it is worth testing now. On December 8, 2026 Google released **Magenta RealTime 3 (MRT3)**, an open model built for this: it listens to live audio and plays a matching part, about 320 ms ahead so that it lands in time, with no click track ([announcement](https://magenta.withgoogle.com/magenta-realtime-3)). You choose its role (bass, drums or other) and describe a style in words.

**The main unknown is whether drums alone give it enough to follow.** Google's examples have it playing *along with* a piano or violin. We found no published test with a drummer as the input. Drums also carry no chords, so on its own it would have to pick the key.

**That is where the hand signs fit.** Feed it the drums *and* the chord the app is already playing. The drummer still leads with signs, and the model fills in a bass line or keys around them. This is our idea and is untested.

**Recommendation:** run a short listening test on recorded drums before building anything. If it sounds good, try it live. Leave the app's code alone until then.

## What already exists

| Project | What it does | Can we use it? |
|---|---|---|
| **[MRT3](https://huggingface.co/google/magenta-realtime-3)** (2.3B parameters) | Live audio in, live accompaniment out. Role and text style. No chord or MIDI input | **Yes, best match.** Code Apache 2.0, weights CC BY 4.0 (credit Google) |
| **[MRT2](https://huggingface.co/google/magenta-realtime-2)** (230M or 2.4B) | Plays the MIDI notes you hold, in a style you describe. About 200 ms to respond. Doesn't listen to live playing | **Yes, second choice.** Signs could drive it directly. Same licenses |
| **[mrt.cpp](https://github.com/betweentwomidnights/mrt.cpp)** | Unofficial MRT3 port with a Windows app and VST3 plugin that take live input | **Yes, the route for a Windows PC.** MIT code; one small team |
| **[UC San Diego co-performance system](https://arxiv.org/html/2604.07612)** | Generates a stem for live audio; its own example is bass for a live drummer | Backup. The paper says code and checkpoints are released; it needs Max/MSP and a GPU server |
| **[LiveBand](https://arxiv.org/html/2606.03803v1)** (150M) | Live audio accompaniment, tested on an RTX 3090 | We found no released weights |
| **[StreamMUSE](https://arxiv.org/pdf/2606.11886)** (120M) | Live MIDI accompaniment to a *melody* | Wrong input for a drummer |
| **[ReaLJam](https://arxiv.org/html/2502.21267v1)** | Live chords for a MIDI *melody* | Wrong input. In its six-person study, players found the chords sometimes random and rated their control 2.7 out of 5 |

"Small" is relative. MRT3 is small for an AI model but still needs a good graphics chip. The truly small one, MRT2 at 230M, doesn't listen.

## Where it could run

### On a Mac (the drummer's machine, which already runs Logic)

Google's own app and plugin need an **M2 Max or newer Max chip, or an M3 Pro or newer Pro chip** ([download page](https://magenta.withgoogle.com/mrt3)). Google's [tested list](https://github.com/magenta/magenta-realtime#hardware-requirements) has M2 Max, M3 Max, M4 Pro and M5 Max. MacBook Airs, standard chips, M1 Pro and M2 Pro are too slow for MRT3, but all of them can run the small MRT2 live.

This is the best place for real use: no network, no fees, next to Logic. **We need to know which chip the drummer has.**

### On a Windows PC with an NVIDIA card

Google supports only offline (not live) use here. mrt.cpp does it live: its authors measured about 30 ms of work for each 40 ms of audio on an RTX 5070 laptop with 8 GB, using the compressed model ([benchmarks](https://github.com/betweentwomidnights/mrt.cpp/blob/main/docs/BENCHMARKS.md)). The model files are about 2.6 GB. **Bryan's PC can't run it.** Its only graphics chip is the built-in Intel UHD 620, with no NVIDIA card. That rules out live use, and even the offline test would be painfully slow. It can still run the app and send recordings to a rented GPU.

### On a rented GPU

| Service | GPU | Price per hour | Notes |
|---|---|---|---|
| [Modal](https://modal.com/pricing) | L4, 24 GB | about $0.74 | $30 of free credit a month |
| Modal | A10, 24 GB | about $0.99 | The free credit covers roughly 30 hours, before CPU and memory |
| [RunPod](https://www.runpod.io/pricing-page) | RTX 4090, 24 GB | $0.89 | A normal rented machine; simpler for a live connection |
| RunPod | RTX 3090, 24 GB | $0.50 | |

Modal prices are its per-second rates times 3,600. Choosing a region adds 15 to 75%, and guaranteed no-interruption running costs three times as much.

- **For the offline test, use Modal.** Send a drum recording, get back a bass track. It should cost well under the free credit.
- **For live playing, treat the cloud as an experiment only.** MRT3 has about 160 ms to spare for audio gear and network together. The StreamMUSE authors measured about 150 ms of base delay to their remote server, and over 60% of their remote setups missed real-time deadlines. A nearby server could do better, but venue Wi-Fi is a poor thing to depend on.

## How it would fit Bandmate

```
drum mics ------------------+
                            +--> MRT3 (role: bass) --> speakers or Logic
app's chord, set by signs --+
```

- **Playing stays simple.** One sign, or "Kazoo, jam with me", turns it on; another turns it off. Style and role are chosen before the gig.
- **It outputs audio, not MIDI.** Logic can mix and add effects but can't swap the instrument. The step-grid parts Kazoo writes now remain the choice when exact notes and Logic's sounds matter.
- **It must not hear itself.** Speakers bleeding into the drum mics would feed its own playing back. In-ears or headphones help; close mics on the kit help more.
- **It should be its own service**, separate from the React app, because it needs the GPU and an audio interface.
- **It needs an instant stop.** Panic must mute its audio directly, not wait for the model.
- **It improvises.** This differs from Kazoo's "only follows commands" rule, so it should be off unless asked for.

## The experiment

**Step 1: listening test, offline, on Modal.** Three drum clips of about a minute: a steady groove, a groove with fills, and one that speeds up. Run each through MRT3 three ways:

1. Drums only, role bass.
2. Drums plus a chord pad that changes every two bars, role bass.
3. The same mix, role other, style "warm Rhodes chords".

Bryan and the drummer listen for: does it lock to the kick, does it follow the chords, does it survive the fills and the speed-up, and would you want to play with it?

**Stop if** the bass wanders off the beat on the steady groove, or ignores the chords in version 2.

**Step 2: live.** The ready-made app on a machine that is fast enough, with headphones. Look for dropouts over ten minutes and ask the drummer whether it feels late.

**Step 3: build.** Only then connect it to signs and Kazoo.

**If step 1 fails,** try MRT2 with the signs' chords as its notes. It won't hear the drums, but it plays the right chords, and the small version runs on any Apple Silicon Mac.

## What we don't know

- How well MRT3 follows drums. Google has [not published test results](https://github.com/magenta/magenta-realtime/blob/main/MODEL-MRT3.md#evaluation) yet.
- Whether a chord pad in the input is enough to steer its harmony.
- Which chip is in the drummer's Mac, and how the kit is miked.
- How well mrt.cpp works outside its authors' machines.
