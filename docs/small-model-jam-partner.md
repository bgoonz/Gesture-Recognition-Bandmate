# Small-model jam partner

Written December 23, 2026. Desk research only: nothing here has been run or heard by us yet.

**Question:** can a small model, running on our own computer or a rented GPU, listen to the drummer and play along?

## Short answer

Yes, it is worth testing now. On December 8, 2026 Google released **Magenta RealTime 3 (MRT3)**, an open model built for this: it listens to live audio and plays a matching part, about 320 ms ahead so that it lands in time, with no click track ([announcement](https://magenta.withgoogle.com/magenta-realtime-3)). You choose its role (bass, drums or other) and describe a style in words.

**The main unknown is whether drums alone give it enough to follow.** Google's examples have it playing *along with* a piano or violin. We found no published test with a drummer as the input. Drums also carry no chords, so on its own it would have to pick the key.

**That is where the hand signs fit.** Feed it the drums *and* the chord the app is already playing. The drummer still leads with signs, and the model fills in a bass line or keys around them. This is our idea and is untested.

**Decision (Bryan, December 23):** one version for everyone, not tied to anybody's hardware, so plan for the cloud. The model runs on a rented GPU, and any laptop with a browser and a decent connection can use it.

**Next:** a listening test on recorded drums, then a live timing test over the internet, both on Modal. Leave the app's code alone until those pass.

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

## Where it runs: the cloud

The browser sends the drums and chords to a GPU server and plays back what returns. The player's computer needs no graphics card.

**Can it stay in time?** Probably, on a good connection. This is an estimate until we measure it.

- MRT3 plays 320 ms ahead. mrt.cpp's [browser page](https://github.com/betweentwomidnights/mrt.cpp/blob/main/docs/WEB.md) sends its audio about 200 ms early, and everything has to fit in that: audio gear, network both ways, and the model.
- The model takes about 30 ms per block on the GPUs its authors tested. We need to measure the ones we rent.
- Modal's own [live video example](https://modal.com/docs/examples/webrtc_yolo) reports round trips of about 30 ms, browser to GPU and back. A [robotics company](https://modal.com/blog/physical-intelligence-runs-real-time-remote-inference-for-robotic-control-on-modal) reports 10 to 15 ms of added network time. Both depend on a GPU in a nearby region.
- Against that, the StreamMUSE authors measured about 150 ms to their remote server, and most of their remote setups missed deadlines. Distance and connection type decide this.

**When the network fails,** the jam part should fade out and the app's own chords, drone and rhythms should carry on. They run on the laptop and don't need the internet. Wired internet or a phone hotspot is safer than venue Wi-Fi.

**Cost while playing.** Bryan's target is a few cents for a few minutes. Estimates for five minutes, including a little CPU and memory:

| Service | GPU | Five minutes | Notes |
|---|---|---|---|
| [RunPod](https://www.runpod.io/pricing-page) | RTX 3090, 24 GB | about 4 cents | $0.50 an hour; stays on until stopped |
| [Modal](https://modal.com/pricing) | L4, 24 GB | about 9 cents | 13 cents if pinned to one [narrow region](https://modal.com/docs/guide/geographic-latency). Speed for MRT3 not yet measured |
| Modal | A10, 24 GB | about 11 cents | 17 cents if pinned to one narrow region |

Startup and idle minutes are billed too. Modal can interrupt a normal session, and guaranteed no-interruption costs three times the base price, so we won't use it for testing. Start the GPU during setup, never mid-song.

**Spending limits, in layers:**

1. **Account cap.** Modal has a [spend limit](https://modal.com/docs/guide/budgets) that stops work which would cost money beyond the free $30 a month. Set it as low as Modal allows before the first run. Modal requires a payment method on file.
2. **One GPU at most**, so a mistake can't start several.
3. **Automatic shut-off** after about a minute with no player connected, and a 30-minute limit per session.
4. **The app shows** when the GPU is on and what the session has cost so far, in setup and not while playing.

One GPU serves one player at a time in the existing server. If many people use the app, each live jam needs its own GPU, and someone has to pay for it.

**Running it locally** can stay as an option for later, using the same server. It needs an M2 Max or M3 Pro Mac or better ([Google](https://magenta.withgoogle.com/mrt3)), or a recent NVIDIA card with about 8 GB ([benchmarks](https://github.com/betweentwomidnights/mrt.cpp/blob/main/docs/BENCHMARKS.md)). Bryan's PC has neither.

**Google's hosted alternative,** [Lyria RealTime](https://ai.google.dev/gemini-api/docs/realtime-music-generation), needs no GPU of our own, but it doesn't take live audio. It can't hear the drummer.

## How it would fit Bandmate

```
drum mics ------------------+
                            +--> browser --> MRT3 in the cloud --> browser --> speakers
app's chord, set by signs --+
```

- **Playing stays simple.** One sign, or "Kazoo, jam with me", turns it on; another turns it off. Style and role are chosen before the gig.
- **It outputs audio, not MIDI.** Logic can mix and add effects but can't swap the instrument. The step-grid parts Kazoo writes now remain the choice when exact notes and Logic's sounds matter.
- **It must not hear itself.** Speakers bleeding into the drum mics would feed its own playing back. In-ears or headphones help; close mics on the kit help more.
- **It should be its own service**, in its own folder, separate from the React app. The app only opens a connection to it.
- **Drum audio leaves the computer** while it is on. The app must say so before the first use.
- **It needs an instant stop.** Panic must mute its audio in the browser, not wait for the model.
- **It improvises.** This differs from Kazoo's "only follows commands" rule, so it should be off unless asked for.

## Can Kazoo change the style while it plays?

Yes. The style prompt can change mid-song without stopping the music, so "Kazoo, make it funkier" can work. We confirmed this in the documentation and code, not by ear.

| Change | Google's own library | mrt.cpp's ready-made server |
|---|---|---|
| Style words | [Live](https://github.com/magenta/magenta-realtime/blob/main/docs/audio_to_audio.md#streaming) | [Live](https://github.com/betweentwomidnights/mrt.cpp/blob/main/docs/JAM.md), blending up to four styles by weight |
| How closely it follows the style or the drums | Live | Live |
| Role (bass, drums, other) | Live | **Fixed when a session starts.** We would add this to the server, or restart the session |

Style and role are separate inputs, so either can change without the other.

**How fast?** The model works 320 ms ahead, so a change can't be heard sooner than about a third of a second after the server applies it. Add the time to recognize the sentence, turn it into a prompt, and send it. The model also leans on up to 20 seconds of its own recent playing, so the style may drift over rather than switch. Nobody has published a figure; measure it in step 2.

**How Kazoo would do it:**

- Two new actions: `set_jam_style` (words and weights) and `set_jam_role`.
- The app keeps the current style as text, such as "warm electric bass, laid-back". Common requests ("funkier", "calmer", "busier") add or swap words with fixed rules. Anything looser goes to the AI, which returns a new style through the same action.
- Fade from the old style to the new one with the blend weights, so it doesn't lurch.
- "Undo" brings back the previous style.
- A hand sign can call a saved style, such as "chorus feel". That is easier mid-song than speaking.
- **Not style:** "louder" is a volume change in the browser, and chords come from the signs. Asking for a key or exact notes in the prompt can't be relied on.

## The experiment

**Step 1: listening test, offline, on Modal.** Three drum clips of about a minute: a steady groove, a groove with fills, and one that speeds up. Public recordings of real drummers will do to start; the drummer's own come later. Run each through MRT3 three ways:

1. Drums only, role bass.
2. Drums plus a chord pad that changes every two bars, role bass.
3. The same mix, role other, style "warm Rhodes chords".

Bryan and the drummer listen for: does it lock to the kick, does it follow the chords, does it survive the fills and the speed-up, and would you want to play with it?

**Stop if** the bass wanders off the beat on the steady groove, or ignores the chords in version 2.

**Step 2: live from the cloud.** Use mrt.cpp's ready-made browser page with a GPU in a nearby region. Play for ten minutes with headphones on home internet, then on a phone hotspot. Count the dropouts and ask whether it feels late. Change the style mid-song and time how long until you hear it. **Stop if** it drops out more than once or twice on home internet.

**Step 3: build.** Only then connect it to signs and Kazoo.

**If step 1 fails,** try MRT2 with the signs' chords as its notes. It won't hear the drums, but it plays the right chords.

## What we don't know

- How well MRT3 follows drums. Google has [not published test results](https://github.com/magenta/magenta-realtime/blob/main/MODEL-MRT3.md#evaluation) yet.
- Whether a chord pad in the input is enough to steer its harmony.
- The real round-trip time from the drummer's connection to a rented GPU, and how the kit is miked.
- How well mrt.cpp works outside its authors' machines.
