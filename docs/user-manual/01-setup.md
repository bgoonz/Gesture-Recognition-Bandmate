# 1. Setting up

[← Manual contents](README.md)

## What you need

- A computer with a **webcam**. A Mac is needed only if you want Logic Pro to make the sound (chapter 5). Without it, Bandmate plays its own built-in sounds on any computer.
- **Chrome or Edge.** That's what it's built and tested on. Safari can't send MIDI, so it can't drive Logic.
- **Internet** to open the web address. Running from the project folder, it's only needed the first time (it downloads the hand tracking and piano sounds); after that, playing works offline.
- Optional: headphones or speakers, and an OpenRouter key if you want Kazoo to understand anything beyond simple commands (chapter 4).

The camera picture never leaves your computer. Talking to Kazoo is optional and asks first, because the browser sends the microphone audio away to turn it into text.

## Opening the app

The easy way: open **https://gesture-bandmate.pages.dev** in Chrome or Edge. There is nothing to install.

It can also run from the project folder on the computer itself:

```powershell
cd C:\MY-WEB-DEV\GestureRecognitionBandmate\app
npm install
npm run dev
```

Then open **http://127.0.0.1:5174** in Chrome or Edge.

Signs and settings are saved in the browser, separately for each address. If you teach signs at one address and want them at the other, use **Save to file** and **Load file** (chapter 2).

You'll see this:

![The app before starting: an empty video area that says Press Start camera + sound](images/01-first-open.png)

Press **Start camera + sound** and allow the camera when the browser asks. The first start takes a few seconds while the piano sounds load. The button then says **Running**.

The very first time, two things happen:

- Bandmate asks **"Want to talk to Kazoo?"** Answer **Yes, listen** or **Not now**. You can change your mind at any time with the Kazoo light at the top (chapter 4).
- It jumps straight to **① Train** with **Just playing** selected, because that's the one thing to record before anything else (chapter 2).

![After starting for the first time: the question about Kazoo, and Train with Just playing waiting to be recorded](images/02-first-start-train.png)

> The green picture with a half circle in these screenshots is the browser's test camera. On your screen you'll see yourself.

## Say what you play

Open ⚙ **Settings** and check **I play**. It starts on **Drums**; you can also pick guitar, bass, keys, another instrument, or no instrument. Training then asks you to show each sign with *that* in your hands. Do this before you record signs. This manual mostly says "drums", but everything works the same for the others.

## Where to put the camera

- Put it where it sees **your hands at about chest height** and a little above your head, the place where you'll show signs. It doesn't need to see the whole kit.
- **Light your hands from the front.** A bright window behind you turns your hands into silhouettes and recognition gets worse.
- Keep it **steady**. If it gets knocked, nothing breaks, but retest a couple of signs.
- The video is mirrored like a mirror: raise your right hand and the hand on the right of the screen goes up.

## The screen at a glance

- **Top bar**, from left to right:
  - **① Train** and **② Play**, and the Start button.
  - The **key**, for example D major.
  - The **time signature** of the rhythms: 4/4, 3/4, 6/8, 5/8, 7/8, 5/4 or 12/8.
  - **⚡ Right away / ⏱ Next bar**: when a sign's change happens. Click to switch (chapter 3).
  - The **tempo**: type a number, or click **Tap** in time (or press **T**).
  - Kazoo's **listening light**: click it, or press **V**, to turn listening on or off.
  - The red **Panic** button and ⚙ **Settings**.
  - If you're using a sign set other than your Main one, its name shows here too.
- **The video:** what the camera sees, with your hand drawn on top. Top left says which sign it sees. Top right shows the chord that's playing, the next chord, and the two knob meters. The four dots at the bottom left are the beats of the bar.
- **The right side:** your signs, the Kazoo log (chapter 4) and a "MIDI out" log (you can ignore that one unless you're setting up Logic). In Train there's also **Ask Kazoo**, where you can type to it.

Next: [Teaching your signs →](02-training.md)
