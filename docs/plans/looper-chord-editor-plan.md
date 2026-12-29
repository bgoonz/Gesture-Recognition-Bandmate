# Looper and chord editor

December 2026. Turns two one-line ideas in [feature-ideas.md](feature-ideas.md) into designs: B8 (looper)
and B1 (chord editor). Built on the branch `looper-chords`.

## Looper: "loop that"

**You play first and decide afterwards.** The bandmate always remembers the chords you just played.
One sign, or "Kazoo, loop that", makes the phrase repeat from the next bar line, and your hands are free.
Play over it and do the same again: that adds a layer.

### What other loopers do

| Tool | How | What we take |
|---|---|---|
| [Ableton Looper](https://www.soundonsound.com/techniques/live-looping) | One button steps through record, overdub and play. With the song running, punch points snap to the bar; the number of bars can be fixed in advance | Snap to the bar; one control. Not the steps: you would have to remember which one you are in |
| [Ableton Capture MIDI](https://help.ableton.com/hc/en-us/articles/360000776450-Capture-MIDI) | Always listens, and makes a clip of what you already played | The whole idea: no "start recording" to time or forget |

### It records the app's notes, not the microphone

- **Bleed.** A microphone near a drummer hears the drums, the speakers and the loop itself. Every layer records
  the ones before it again, and noise and feedback build up (the Sound on Sound article warns of this too).
- **Tempo and key.** Notes follow a new tempo, Logic's clock and a new key. Recorded sound does not.
- **Logic.** Notes go out over MIDI like everything else, on the same tracks. Sound could not.
- **It is one thing less to set up:** no headphones, no measuring the delay, and the microphone stays Kazoo's.

The price: it can't loop what you sing or hit. Rhythms, drums, written parts, the drone and chord loops are not
recorded, because they already repeat by themselves.

### How it decides, so that you don't have to

| Question | Answer |
|---|---|
| Where does the phrase start? | In the bar of your first chord after the last loop, or after a whole bar of silence |
| How long is it? | If you played the same thing round and round, once round. Otherwise 1, 2, 4, 8 or 16 bars when that holds every chord; or else exactly the bars you played |
| When does it start? | On the next bar line, whatever "changes land" is set to. If a chord sign is still waiting for its bar, that bar is included |
| Your last chord? | The loop takes it over: it rings on until the first chord comes round, so there is no gap |
| A second layer? | Comes back over the same bars you played it over. It is as long as the first, or 2 or 4 times that |
| Loose timing? | Chords move to the nearest half beat, and half a beat apart still counts as the same round |

Say a number to override the length: "loop the last four bars". The most is 16 bars and 8 layers.

### With the rest of the app

- **Signs:** *Loop what I just played*, the same for the last 2, 4 or 8 bars, *Take off the last loop layer*, *Mute the loop*.
- **Kazoo:** "loop that", "loop the last four bars", "take off the last layer", "mute the loop", "bring the loop back", "stop the loop", "undo".
- **Key L**, and buttons in Play.
- The Stop sign pauses it. Sections save it. Drop out, fade out and "back in after 4 bars" include it. "Chord off" stops only the chord you hold.
- The bass groove, the arpeggio and written parts follow the loop's first layer.
- The video shows one block per bar, with the current one lit.

## Chord editor

In Train, a chord sign has **Choose the exact notes**: a three-octave keyboard with the chord's notes lit. Click keys
to add or remove notes and hear the result. Every change is saved with the sign.

- Pad and keys play exactly those notes. The bass plays the root, another note, or nothing.
- The chord is named for you (Cmaj7, D/F#). Notes with no usual name are listed.
- The notes stay the same when the key changes, as chords picked by name do. Picking from the Chord menu goes back to a plain chord.
- Modifiers (minor, seventh and so on) work on it. So do chord loops and the looper: one note per sign makes a melody to loop.
- A keyboard, not a piano roll: a sign is one chord, so there is no time to draw.

## Choices left open by the ideas list

- No record button and no arming. If it turns out to be missed, a fixed-length "record the next 4 bars" is the thing to add.
- Knob moves (raising and tilting the hand) are not recorded: they stay live, over the whole mix.
- Hits from the `drum-triggers` branch could be recorded the same way later.
