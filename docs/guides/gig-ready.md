# Gig ready

Dec 29, 2026 · on the branch `gig-ready`, not on `main` yet

Getting through a gig without surprises: check everything first, need no internet, stop with a foot,
and keep playing when Logic drops out.

## Try it on a laptop, with bare hands

Run `npm install` once in `app`, then `npm run build` and `npm run preview`, and open http://127.0.0.1:5174.
Your signs are there, because it is the same address as always. Close `npm run dev` first: it uses that address too.

1. **Soundcheck.** Press **Soundcheck** at the top, then **Start**. Work down the list: show each sign once
   (they make no sound here), play a chord and say whether you heard it, save your signs to a file.
   When every line has a tick, one large **Play** button appears. Try covering the camera too: it says the picture is too dark.
2. **No internet.** When Soundcheck says “Opens and plays with no internet”, stop the preview in the
   terminal (Ctrl+C) and reload the page. It opens, finds your hands and plays. The **Install** button on the
   same line gives it its own window and icon.
3. **A switch without a foot switch.** In Settings, under Set up once, press **Choose** next to “Switch that stops
   everything” and press any key, for example B. Play something, then press B. Do the same for “Switch to talk to Kazoo” and hold it while you talk.
4. **Timing nudge.** In Settings, Exact numbers, set changes to land on the next bar, start a rhythm with the metronome on, and move
   “Timing nudge”. Below 0 is earlier. The metronome stays where it is.

Losing Logic can't be tried without Logic or another MIDI program. It is covered by browser tests with pretend ports.

## How it behaves

| What | What happens |
|---|---|
| Logic's clock goes silent mid-song | After half a second Bandmate keeps the beat itself, at Logic's tempo, with no gap. The top bar shows that tempo. Logic takes over again when its clock is back |
| Logic was away for long | The beat fits, but the bar line may be slightly off. Stop and Play in Logic puts it right |
| Logic's MIDI port goes away | The chord, drone and knobs start again on this computer, and in Logic when the port is back |
| A new version is published | It is downloaded and waits. “New version: update” shows in the top bar before Start, never while playing. Another open Bandmate window has to be closed first |
| A MIDI foot switch | Works while Logic is in front. A key only works while Bandmate is |
| A pedal that switches over at each press | Works for both. Panic counts both directions |

## Choices made

- **Soundcheck only shows lines that apply:** nothing about Logic when the sound comes from this computer, nothing about Kazoo when it is off.
- **“Play anyway” is always there.** Soundcheck never stands between the player and the stage.
- **Updates wait for a press.** The hosting plan suggested tagged releases. This gives the same safety without a release step, but it means the live site shows a new version only after pressing the button.
- **Switches are chosen by pressing them,** and any MIDI note, control or program change works, as do pedals that type a key.
- **The tempo Bandmate took over from Logic is kept** as its own tempo afterwards.
- **Kazoo needs the internet** unless “Recognize speech on this computer” is on. Soundcheck says so.

## Not built

- Checking on real hardware: a foot switch, and Logic's own clock on a Mac.
- An automatic timing offset for the browser synth.
