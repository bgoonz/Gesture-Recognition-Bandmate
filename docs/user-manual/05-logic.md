# 5. Playing through Logic Pro

[← Manual contents](README.md)

Out of the box, Bandmate plays its own sounds in the browser: a pad, a piano, a bass, a drone and some percussion. They're fine for practice. For a gig, you want the real thing: Bandmate decides **what** to play, and **Logic Pro on the Mac** decides **how it sounds**, with its own instruments, effects and your mix.

Bandmate talks to Logic over MIDI, inside the Mac. Nothing to install in Logic.

```
your hands → Bandmate (Chrome) → MIDI → Logic Pro → your speakers / PA
```

## The setup, once

The full step-by-step guide, with every Logic menu, lives in **[Logic integration](../integrations/logic-integration.md)**. In short:

1. **Make a virtual MIDI cable** on the Mac called `Bandmate` (Audio MIDI Setup → IAC Driver). Optionally a second one, `Bandmate Clock`, so Bandmate can follow Logic's tempo.
2. **Build the Logic project once** and save it as a template: seven instrument tracks (Pad, Keys, Bass, Drone, Groove Bass, Riff, Perc), each listening on its own MIDI channel, all armed.
3. Optionally, **Live Loops** for song sections, and Logic's **Learn** to connect Bandmate's four knobs and scene buttons.

Plan about 30 to 45 minutes for this the first time. After that it's just "open the template".

## Every time you play

1. Open your **Bandmate** template in Logic.
2. Open Bandmate in Chrome and press **Start camera + sound**.
3. ⚙ Settings → **MIDI and Logic Pro** → **Send MIDI to**: pick **IAC Driver Bandmate**. Leave **Follow the DAW's clock from** on *auto*: it finds the `Bandmate Clock` cable by itself.
4. Tick **Mute browser sound** in Settings, so you only hear Logic.

![The bottom of Settings: MIDI and Logic Pro (Send MIDI to, and the clock), then the Kazoo key](images/12-settings-bottom.png)

If the Bandmate port disappears in the middle of a song (Logic quits, the Mac sleeps), the browser sound takes over until it's back, so the music doesn't simply vanish.

## Which part goes where

You don't need to remember this, but it helps when building the Logic project:

| Logic track | Plays | MIDI channel |
|---|---|---|
| Pad | The chord | 1 |
| Keys | The chord, an octave up | 2 |
| Bass | The chord's root | 3 |
| Drone | The key's root and fifth | 4 |
| Groove Bass | The "Bass groove" rhythm | 5 |
| Riff | The "Arpeggio" rhythm | 6 |
| Perc | Shaker and congas | 10 |
| *(no track)* | Song sections (scenes), stop, and the 4 knobs | 16 |

The four knobs arrive as MIDI controllers 20 (Intensity), 21 (Brightness), 22 (Space) and 23 (Movement). What each one actually does to the sound (filter, reverb, LFO…) is up to whoever builds the Logic project, using Logic's Learn.

## Seeing what's being sent

The **MIDI out** panel on the right lists every message Bandmate sends, coloured by part. If Logic stays silent but this log is busy, the problem is on the Logic side (track channels, arming, or the port).

![The MIDI out log: every note and knob message, coloured by part](images/10-midi-log.png)

## Tempo

To start with, **Logic sets the tempo**: set each song's BPM in Logic. While Logic is playing, Bandmate follows its bars through the `Bandmate Clock` cable, and the tempo button at the top shows "DAW". When Logic is stopped, Bandmate uses its own tempo (tap it in with T). Following *your* playing is possible later, see section 4 of [Logic integration](../integrations/logic-integration.md).

Next: [Settings →](06-settings.md)
