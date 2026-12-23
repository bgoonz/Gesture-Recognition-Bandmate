# 1. Setting up

[← Manual contents](README.md)

## What you need

- A computer with a **webcam**. A Mac is needed only if you want Logic Pro to make the sound (chapter 5). Without it, Bandmate plays its own built-in sounds on any computer.
- **Chrome or Edge.** That's what it's built and tested on. Safari can't send MIDI, so it can't drive Logic.
- **Internet for the piano sound** the first time. The hand tracking itself works offline.
- Optional: headphones or speakers, and an OpenRouter key if you want Kazoo to understand anything beyond simple commands (chapter 4).

The camera picture never leaves your computer. Talking to Kazoo is optional and asks first, because the browser sends the microphone audio away to turn it into text.

## Opening the app

For now Bandmate runs from the project folder. Someone (Bryan, for now) starts it with:

```powershell
cd C:\MY-WEB-DEV\GestureRecognitionBandmate\app
npm install
npm run dev
```

Then open **http://127.0.0.1:5174** in Chrome or Edge. (A version you just open from a web address, with no setup, is planned in [the hosting plan](../plans/hosting-plan.md).) Signs and settings from the older test page carry over automatically.

You'll see this:

![The app before starting: an empty video area that says Press Start camera + sound](images/01-first-open.png)

Press **Start camera + sound** and allow the camera when the browser asks. The first start takes a few seconds while the piano sounds load. The button then says **Running**.

The very first time, Bandmate jumps straight to **① Train** with **Just playing** selected, because that's the one thing to record before anything else (chapter 2).

![After starting for the first time: Train mode opens with Just playing waiting to be recorded](images/02-first-start-train.png)

> The green picture with a half circle in these screenshots is the browser's test camera. On your screen you'll see yourself.

## Where to put the camera

- Put it where it sees **your hands at about chest height** and a little above your head, the place where you'll show signs. It doesn't need to see the whole kit.
- **Light your hands from the front.** A bright window behind you turns your hands into silhouettes and recognition gets worse.
- Keep it **steady**. If it gets knocked, nothing breaks, but retest a couple of signs.
- The video is mirrored like a mirror: raise your right hand and the hand on the right of the screen goes up.

## The screen at a glance

- **Top bar:** ① Train and ② Play, the Start button, the **key** (for example D major), the **time signature** (4/4, 3/4, 6/8, 5/8, 7/8, 5/4 or 12/8, for the rhythms), the **tempo** ("♩ 90 · tap": click it in time, or press T, to set the tempo), Kazoo's **listening light** (click it, or press V, to turn listening on or off), the red **Panic** button, and ⚙ **Settings**. If you're using a vocabulary other than your Main one, its name shows here too.
- **The video:** what the camera sees, with your hand drawn on top. Top left says which sign it sees. Top right shows the chord that's playing, the next chord, and the two knob meters. The four dots at the bottom left are the beats of the bar.
- **The right side:** your signs and a "MIDI out" log (you can ignore the log unless you're setting up Logic).

Next: [Teaching your signs →](02-training.md)
