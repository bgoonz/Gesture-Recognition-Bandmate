# 4. Kazoo, the AI bandmate

[← Manual contents](README.md)

Kazoo is the part of Bandmate you can **talk to**. Say its name, then what you want ("*Kazoo*, bring in the congas"), and Kazoo does it. It's handy for things you don't have a sign for, and for changing settings without stopping to find them.

Kazoo **only does what you ask**. It never decides to change the music on its own, and it ignores everything you say that doesn't start with its name.

## Talking to Kazoo

Kazoo starts listening when you press **Start camera + sound**. There's nothing to press after that.

- **In one go:** "*Kazoo*, go to the four chord."
- **Or in two:** say "*Kazoo*", wait for the glowing badge on the video, then say what you want within about 6 seconds.

**On the video**, at the top, Kazoo shows what it's doing:

- **"Say “Kazoo”"** (small and grey): it's waiting for its name. The words the microphone picks up flash underneath for a moment, so you can see it hears you.
- **🎤 "Kazoo is listening…"** (big, glowing yellow): it heard its name. Your words appear as you speak.
- **🎤 "Kazoo heard you"** (green): it's doing what you asked. Its answer then shows at the bottom of the video.
- **"Kazoo can't hear"** (red): with the reason, for example no internet or the microphone is blocked.

![The video with the big glowing "Kazoo is listening…" badge](images/09-kazoo-listening.png)

The small **light in the top bar** says the same thing in a word (listening, yes?, on it, off), and clicking it turns listening on or off.

What Kazoo heard and its one-line answer show at the bottom of the video for a few seconds, and stay in the MIDI log with a ✦. Rhythm and time-signature changes wait for the next bar, so the answer first says what's coming ("congas starts at the next bar"), then changes to a ✓ once it's actually playing ("✓ Congas now playing in 6/8"):

![The video with "bring in the congas" and Kazoo's answer, "congas starts at the next bar"](images/09-kazoo-heard.png)

**Turning it off:** click the light, press **V**, or untick ⚙ Settings → **Listen for "Kazoo"**. It stays off until you turn it back on. Do this for songs whose lyrics say "kazoo".

Kazoo makes no sound of its own: all its feedback is on screen, so it never gets in the way of the music.

**"*Kazoo*, stop"** acts the moment Kazoo hears it, without waiting for you to finish the sentence. The red **Panic** button and the **Esc** key are always there too, and don't depend on Kazoo hearing you.

## When Kazoo doesn't do what you said

Open the **Kazoo log** on the right (under your signs). It lists, newest first, everything the microphone heard while Kazoo was listening, which part Kazoo took as the command, whether Bandmate understood it by itself or needed the AI, what it did, and what it answered. Most problems show up there: the name wasn't heard, a word was misheard ("Congress" for "congas"), or the request needed the AI and there's no key.

## Things you can say

| You say | Kazoo does |
|---|---|
| "bring in the congas", "add the shaker", "start the bass" | Starts that rhythm on the next bar |
| "stop the congas", "drop the arp", "no more shaker" | Stops it on the next bar |
| "go to the four chord", "chord five", "play the one" | Plays that chord of the key |
| "play a one four five", "1 5 6 4, two bars each", "twelve bar blues", "play a chord progression" | Loops those chords from the next bar, in the current time signature, on top of the rhythms already playing. With no details, Kazoo picks a common progression; ask again for a different one |
| "stop the progression" | Ends the loop and its chords on the next bar; rhythms keep going. Showing a chord sign also takes over from the loop |
| "chord off", "drone on", "stop the drone" | What it says |
| "louder", "bigger", "build it up" / "quieter", "bring it down" | Nudges Intensity up or down |
| "brighter" / "darker" | Nudges Brightness |
| "more reverb", "more space" / "drier" | Nudges Space |
| "tempo 100", "120 bpm" | Sets the tempo |
| "congas in 6/8", "switch to 3/4", "back to 4/4" | Changes the time signature on the next bar (every rhythm has a 4/4, 3/4 and 6/8 version) |
| "scene 2" | Starts song section 2 in Logic |
| "stop", "stop everything", "panic" | Stops everything at once |
| "sign one is called position one", "rename sign two to chorus" | Renames a sign you've recorded. The old name keeps working |
| "position one should turn the congas on and off", "put a two five one on sign two" | Changes what a sign does. Rhythms, the drone and chord loops become on/off |
| "put that on sign two" | Gives the sign the last thing Kazoo added |
| "undo", "go back", "never mind" | Puts back what Kazoo last changed (chord, drone, rhythms, time signature, knobs, settings). Say it again to go back further |

Those simple commands **don't need the OpenRouter key**. Once Kazoo has the words, they work **instantly and for free**: Bandmate understands them by itself, with no AI. Each thing Kazoo does also shows in the MIDI log with a ✦.

Anything else ("make tilt control space", "shorter hold time", "put it in E minor and turn on seventh chords") goes to an AI model, which picks from the same list of things Bandmate can do. For that you need an **OpenRouter key** (below). Kazoo can change: the key, the tempo, any knob, which knobs height and tilt control, knob sensitivity, hold time, strictness, the motion limit, when chord changes land, 7th chords, the metronome, and muting the browser sound.

Kazoo **can't** record new signs (that's Train; it can rename and reassign the ones you have), write brand-new melodies yet, or change Logic's own tempo.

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
