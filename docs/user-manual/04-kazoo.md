# 4. Kazoo, the AI bandmate

[← Manual contents](README.md)

Kazoo is the part of Bandmate you can **talk to**. Say or type what you want ("bring in the congas", "louder", "go to the five chord") and Kazoo does it. It's handy for things you don't have a sign for, and for changing settings without stopping to find them.

Kazoo **only does what you ask**. It never decides to change the music on its own.

![The Kazoo chat: "bring in the congas", "louder" and "go to the five chord", each with Kazoo's short answer](images/09-kazoo-chat.png)

## Talking to Kazoo

- **Speak:** press **🎤 Talk** (or the **V** key), say your request, and stop talking. What it heard shows up as a caption on the video, then the answer.
- **Type:** use the box under the chat and press Enter.

Kazoo answers in one short line, and the small grey line above each answer shows exactly what it did.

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

Those simple commands work **instantly, for free, and without the internet**: Bandmate understands them by itself.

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
- 🎤 Talk uses the browser's built-in speech recognition, which sends the **audio to Google** (Chrome) or **Microsoft** (Edge) to turn it into text. A fully local version is planned (below).

## Coming later

These are planned, not built yet. Details in [the Kazoo voice plan](../kazoo-voice-plan.md).

- **Wake word:** just say "*Kazoo*, …" without pressing anything, with speech recognition running on your own computer.
- **New parts on request:** "Kazoo, give me a funky bass line" and the AI writes a short pattern that plays on the next bar.
- **A library of favorites:** Kazoo tries patterns you've liked before (instantly, no AI) before writing a new one. If you don't like what it picked, say "from scratch" and it writes a fresh one; start a request with "from scratch" to skip the library. "Keep this" saves the one that's playing.

Next: [Playing through Logic Pro →](05-logic.md)
