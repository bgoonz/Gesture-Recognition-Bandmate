# 4. Kazoo, the AI bandmate

[← Manual contents](README.md)

Kazoo is the part of Bandmate you can **talk to**. Say its name, then what you want ("*Kazoo*, bring in the congas"), and Kazoo does it. It's handy for things you don't have a sign for, and for changing settings without stopping to find them.

Kazoo **only does what you ask**. It never decides to change the music on its own, and it ignores everything you say that doesn't start with its name.

## Talking to Kazoo

The first time you press **Start camera + sound**, Bandmate asks once whether Kazoo may listen. After a yes, it starts listening with every Start.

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

**If you pause mid-sentence** ("Kazoo, can you play…"), Kazoo waits about four seconds for the rest. If nothing comes, it asks instead of guessing. "Never mind" drops it.

**In a loud room:** hold **K** and just say what you want, without the name. Everything you say until you let go counts as one request, so you can pause to think. This works even with listening off; the microphone is only used while you hold the key (and about 3 seconds after).

**By typing:** in Train, the **Ask Kazoo** box takes the same requests, with a few suggestions to click.

**Turning it off:** click the light, press **V**, or untick ⚙ Settings → **Listen for "Kazoo"**. It stays off until you turn it back on. Do this for songs whose lyrics say "kazoo".

Kazoo makes no sound of its own: all its feedback is on screen, so it never gets in the way of the music.

**"*Kazoo*, stop"** acts the moment Kazoo hears it, without waiting for you to finish the sentence. The red **Panic** button and the **Esc** key are always there too, and don't depend on Kazoo hearing you.

## When Kazoo doesn't do what you said

Open the **Kazoo log** on the right (under your signs; in Play it starts closed). It reads like a chat, newest first: what you asked, and what Kazoo answered. Under each request there are small labels you can open:

- **Code:** the Strudel Kazoo wrote for each part it changed.
- **Error:** what went wrong, if something did.
- **Details:** the exact words the microphone heard, whether Bandmate understood them by itself or needed the AI, and what it did.

Most problems show up there: the name wasn't heard, a word was misheard ("Congress" for "congas"), or the request needed the AI and there's no key. Talk that wasn't for Kazoo is under **Heard, not for Kazoo**.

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
| "tempo 100", "a bit faster", "slow it down", "half time" | Changes the tempo |
| "key of E minor", "up a whole step" | Changes the key |
| "brightness to 80", "reverb all the way down" | Sets a knob (0 to 100) |
| "seventh chords on", "metronome off", "chords should change on the next bar" | Changes a setting; the answer shows old → new |
| "just the congas", "stop everything but the shaker", "bring in everything" | Picks which rhythms play |
| "drop out for four bars", "come back in", "fade out", "build over eight bars" | A break, and changes that take several bars |
| "add my chords" | Each chord sign you show joins the end of the loop. "Stop adding" goes back to normal |
| "take out the last chord" | Shortens the loop |
| "give me a drum beat with kick, snare and hi-hats" | A plain beat with exactly those drums, with no AI. The kit: kick, snare, hi-hats, open hat, clap, rim, toms, crash, ride, cowbell, tambourine, shaker, congas |
| "add a cowbell", "take out the hi-hats" | Changes the plain beat |
| "kill the drums" / "bring the drums back" | Stops or restarts the drums and hand percussion. Chords, bass and everything else keep playing |
| "give me a funky bass line", "write a busy drum part", "make the drums simpler" | Writes or rewrites one layer (drums, percussion, bass or riff) with the AI. Bass and riffs follow your chords, and the other layers keep playing |
| "keep this" | Keeps that part. Ask for it again in similar words and it plays at once, with no AI. "From scratch, …" asks for a new one |
| "what's playing?", "what can I say?" | Answers on the video |
| "congas in 6/8", "play a rhythm in 5/8", "switch to 3/4", "back to 4/4" | Changes the time signature on the next bar (4/4, 3/4, 6/8, 5/8, 7/8, 5/4 or 12/8). A plain drum beat is rewritten to suit; a part the AI wrote is cut to fit, and you can ask for it to be rewritten. "A rhythm" on its own means the congas |
| "scene 2" | Starts song section 2 in Logic |
| "stop", "stop everything", "panic" | Stops everything at once |
| "sign one is called position one", "rename sign two to chorus" | Renames a sign you've recorded. The old name keeps working |
| "position one should turn the congas on and off", "put a two five one on sign two" | Changes what a sign does. Rhythms, the drone and chord loops become on/off |
| "put that on sign two" | Gives the sign the last thing Kazoo added |
| "undo", "go back", "never mind" | Puts back what Kazoo last changed (chord, drone, rhythms, time signature, knobs, settings). Say it again to go back further |

You can put several in one sentence: "bring in the congas and go to the four chord". If Kazoo isn't sure, it suggests the nearest thing it knows.

Those simple commands **don't need the OpenRouter key**. Once Kazoo has the words, they work **instantly and for free**: Bandmate understands them by itself, with no AI. Each thing Kazoo does also shows in the MIDI log with a ✦.

Anything else ("make tilt control space", "it keeps firing by accident", and writing new parts) goes to an AI model, which picks from the same list of things Bandmate can do. For that you need an **OpenRouter key** (below). Kazoo can change: the key, the tempo, any knob, which knobs height and tilt control, knob sensitivity, hold time, strictness, the motion limit, when chord changes land, 7th chords, the metronome, and muting the browser sound.

Kazoo **can't** record new signs (that's Train; it can rename and reassign the ones you have) or change Logic's own tempo.

A **stop always wins**: if you say "stop" while Kazoo is still thinking about an earlier request, the earlier one is cancelled so it can't start music after you stopped.

## Setting up the AI (optional)

1. Make an account at **openrouter.ai**, add a little credit, and create a key. **Set a spending limit on the key** while you're there.
2. In Bandmate: ⚙ Settings → **AI bandmate (Kazoo)** → paste the key. It's stored only in this browser.
3. Pick the model. **Claude Haiku** is fast and costs well under a cent per request. Sonnet is smarter and about 20 times the cost.

Bandmate also limits itself to one AI request every 2 seconds and 300 per session.

## Privacy

- Simple commands never leave your computer.
- Anything sent to the AI goes as **text** to OpenRouter.
- Listening uses the browser's built-in speech recognition. While the light is on, the browser **streams the microphone audio to Google** (Chrome) or **Microsoft** (Edge) to turn it into text, so it needs the internet. Bandmate only acts on what follows "Kazoo", but the audio is sent the whole time. Turn listening off when you don't need it.
- Newer versions of Chrome can recognize speech **on this computer** instead: ⚙ Settings → Advanced → **Recognize speech on this computer**. It downloads the language once (about 60 MB), then no audio is sent anywhere and it works offline. It's new, so it is off by default.
- Without the internet, Kazoo can't hear you. Signs, keys, Panic and everything else still work.

## Coming later

Planned, not built yet. Details in [the Kazoo roadmap](../plans/kazoo-roadmap.md).

- **Song sections:** "save this as the chorus", then "go to the chorus".
- **"On this sign":** show a sign instead of saying its name.
- **A foot switch** for Panic and for talking.

Next: [Playing through Logic Pro →](05-logic.md)
