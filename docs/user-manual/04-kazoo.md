# 4. Kazoo, the AI bandmate

[← Manual contents](README.md)

Kazoo is the part of Bandmate you can **talk to**. Say its name, then what you want ("*Kazoo*, bring in the congas"), and Kazoo does it. It's handy for things you don't have a sign for, and for changing settings without stopping to find them.

Kazoo **only does what you ask**. It never decides to change the music on its own, and it ignores everything you say that doesn't start with its name.

## Talking to Kazoo

Kazoo starts listening when you press **Start camera + sound**. There's nothing to press after that.

- **In one go:** "*Kazoo*, go to the four chord."
- **Or in two:** say "*Kazoo*", wait for the blip, then say what you want within about 6 seconds.

The **light in the top bar** shows what Kazoo is doing:

| Light | Means |
|---|---|
| 🟢 **Kazoo: listening** (slowly pulsing) | Waiting for its name |
| 🟡 **Kazoo: yes?** | It heard its name (you also hear a short blip) and is waiting for the rest |
| 🔴 **Kazoo: mic blocked** | The browser isn't allowed to use the microphone: allow it in the address bar, then click the light |
| ⚪ **Kazoo: off** | Listening is turned off |

![The top bar with Kazoo's light showing "yes?"](images/09-kazoo-listening.png)

What Kazoo heard and its one-line answer show at the bottom of the video for a few seconds:

![The video with "bring in the congas" and Kazoo's answer, "congas starts at the next bar"](images/09-kazoo-heard.png)

**Turning it off:** click the light, press **V**, or untick ⚙ Settings → **Listen for "Kazoo"**. It stays off until you turn it back on. Do this for songs whose lyrics say "kazoo".

**"*Kazoo*, stop"** acts the moment Kazoo hears it, without waiting for you to finish the sentence. The red **Panic** button and the **Esc** key are always there too, and don't depend on Kazoo hearing you.

## Things you can say

| You say | Kazoo does |
|---|---|
| "bring in the congas", "add the shaker", "start the bass" | Starts that rhythm on the next bar |
| "stop the congas", "drop the arp", "no more shaker" | Stops it on the next bar |
| "go to the four chord", "chord five", "play the one" | Plays that chord of the key |
| "chord off", "drone on", "stop the drone" | What it says |
| "louder", "bigger", "build it up" / "quieter", "bring it down" | Nudges Intensity up or down |
| "brighter" / "darker" | Nudges Brightness |
| "more reverb", "more space" / "drier" | Nudges Space |
| "tempo 100", "120 bpm" | Sets the tempo |
| "scene 2" | Starts song section 2 in Logic |
| "stop", "stop everything", "panic" | Stops everything at once |

Once Kazoo has the words, those simple commands work **instantly and for free**: Bandmate understands them by itself, with no AI. Each thing Kazoo does also shows in the MIDI log with a ✦.

Anything else ("make tilt control space", "shorter hold time", "put it in E minor and turn on seventh chords") goes to an AI model, which picks from the same list of things Bandmate can do. For that you need an **OpenRouter key** (below). Kazoo can change: the key, the tempo, any knob, which knobs height and tilt control, knob sensitivity, hold time, strictness, the motion limit, when chord changes land, 7th chords, the metronome, and muting the browser sound.

Kazoo **can't** teach or record signs (that's Train), write brand-new melodies yet, or change Logic's own tempo.

A **stop always wins**: if you say "stop" while Kazoo is still thinking about an earlier request, the earlier one is cancelled so it can't start music after you stopped.

## Setting up the AI (optional)

1. Make an account at **openrouter.ai**, add a little credit, and create a key. **Set a spending limit on the key** while you're there.
2. In Bandmate: ⚙ Settings → **AI bandmate (Kazoo)** → paste the key. It's stored only in this browser.
3. Pick the model. **Claude Haiku** is fast and costs well under a cent per request. Sonnet is smarter and about 20 times the cost.

Bandmate also limits itself to one AI request every 2 seconds and 300 per session.

## Privacy

- Simple commands never leave your computer.
- Anything sent to the AI goes as **text** to OpenRouter.
- Listening uses the browser's built-in speech recognition. While the light is on, the browser **streams the microphone audio to Google** (Chrome) or **Microsoft** (Edge) to turn it into text, so it needs the internet. Bandmate only acts on what follows "Kazoo", but the audio is sent the whole time. Turn listening off when you don't need it. A version that runs fully on your computer is planned (below).
- Without the internet, Kazoo can't hear you. Signs, keys, Panic and everything else still work.

## Coming later

These are planned, not built yet. Details in [the Kazoo voice plan](../kazoo-voice-plan.md).

- **Listening that stays on your computer:** a "Kazoo" detector and speech recognition that run locally, so no audio leaves the laptop and it works offline.
- **New parts on request:** "Kazoo, give me a funky bass line" and the AI writes a short pattern that plays on the next bar.
- **A library of favorites:** Kazoo tries patterns you've liked before (instantly, no AI) before writing a new one. If you don't like what it picked, say "from scratch" and it writes a fresh one; start a request with "from scratch" to skip the library. "Keep this" saves the one that's playing.

Next: [Playing through Logic Pro →](05-logic.md)
