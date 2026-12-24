# Signs that may move, and modifiers

Status: built on the `sign-modifiers` branch, 2026-12-23. Tested with generated hands, not yet with
real ones. Everything can be tried bare-handed in front of a laptop camera; no kit or sticks needed.
It replaces the *training* part of [motion-signs-plan.md](motion-signs-plan.md). How movement
is recognized (comparing against your own recorded takes) stays as it is.

## The idea

- **A sign is whatever you record.** It may hold still or move. You never choose which.
- **A modifier is a move you add to a sign.** It starts from the sign and changes what that sign does.

The word "movement" disappears from the app. The buttons are **+ New sign**, **+ Add synonym**
and **+ Add modifier**.

| Button | Means | Example |
|---|---|---|
| New sign | A new thing to say | One finger up: chord I |
| Add synonym | Another way to say the same thing | A swipe: also chord I |
| Add modifier | The same sign, changed | One finger up, then a turn: chord I, minor |

(The gestures here are only examples. You choose them all.)

## The choices

| Question | Recommendation |
|---|---|
| One modifier for every chord, or one per sign? | You teach it on one sign. A tick box, **on** by default, makes it work on all your chord signs. |
| How long does it last? | Until the next chord. It is never a mode you have to turn off. |
| A modifier ends on the shape of another sign? | The modifier wins and the other sign stays silent. Training warns you about it. |
| Movements already trained? | They keep working as signs. Nothing needs recording again. |
| Diatonic chords ticked? | The key still picks the plain chord. The modifier changes that chord, once. |

## Playing

1. **Show the sign.** It plays straight away, exactly as today.
2. **Make the modifier's move.** The chord changes just after the move ends.
3. **Show any other sign.** It plays plain.

- **Quick version:** move off the sign before its hold time is up (0.2 seconds) and only the
  changed chord plays. On "next bar", both land on the bar line, so you hear only the changed one.
- **Back to plain:** drop your hand, then show the same sign again.
- **After a modifier,** the hand's starting and ending shapes are ignored until they have been
  gone for 0.3 seconds, so nothing fires by accident. Any *other* sign works at once.
- **Unsure means nothing happens.** The plain chord carries on.

### When the sign itself moves

Make the sign, pause for a moment, then make the modifier within about 1.5 seconds. The pause
is what separates "the end of the sign" from "the start of the modifier". Still signs don't
need it, so they are the easier choice for anything you modify often.

## What a modifier can do

**The menu follows what the sign already means.** A modifier changes that meaning; it never turns
the sign into something unrelated. A Stop sign offers other ways to stop, never a chord quality.

| Sign means | Modifier choices | Works on all signs of that kind |
|---|---|---|
| **Chord** (in the key or by name) | swap major/minor, minor, major, augmented, diminished, seventh | Yes, tick box |
| **Rhythm** or part | only this one (the other rhythms stop) | Yes, tick box |
| | another rhythm instead | No, just this sign |
| **Stop** | back in after 1, 2, 4 or 8 bars | Yes, tick box |
| | stop only the chord, stop only the rhythms, stop everything for good (panic) | No, just this sign |
| **Tone** (drone) | another drone instead | No, just this sign |
| **Chord loop** | another loop instead | No, just this sign |
| **Scene** | another scene instead | No, just this sign |

A sign that plays nothing yet can't have a modifier. If you change what a sign means, a modifier that
no longer fits goes quiet, and training asks you to pick another change.

**If the plain sign already acted:**

- **Chords** just change.
- **On/off signs** (a rhythm, part, loop or drone) are switched back first, so you get the changed action *instead*.
- **Stops** have already gone quiet. The modifier brings back what it should have left alone, on the
  next bar: "stop only the rhythms" brings the chord and drone back.
- **Scenes** can't be taken back, so the other scene comes after the first. The quick version avoids that.

**"Back in after 4 bars"** counts bar lines from the stop. Anything you play in the meantime stays:
play a new chord while everything is out, and only the rhythms come back under it. Making the Stop
sign again brings it all back early, and any other stop cancels it.

There is no fade on the Stop sign: by the time a modifier is made, the music has already stopped.

**Not possible:** a modifier on "Just playing", or on another modifier.

### Chord details

- **Diatonic ticked:** in D major, ii is Em. "Major" makes it E. "Swap" does the same, and turns I into Dm.
- **Seventh:** in the key, it is the key's own seventh (V becomes A7, I becomes Dmaj7). On a chord
  picked by name, major gives a plain 7 (A7) and minor gives m7.
- **"Seventh chords" switched on in Settings:** minor, major, swap and diminished keep a seventh.
  Augmented has three notes.
- **Bass and arpeggio** follow the changed chord, so they don't clash with it.
- **While a chord loop plays:** if chord signs *take over*, a modified chord takes over too. If
  they *add* or *swap*, the loop keeps the plain chord and the modifier changes only what you hear now.
- **The Stop sign** remembers the changed chord and brings it back.

## Which hand counts

A sign is made with one hand, so **only the hand closest to the camera counts**, in training
and in playing. The other hand is left out: it isn't recorded, recognized or drawn on the video.

- **Closest means looks biggest.** The other hand has to look 15% bigger to take over, so two hands
  side by side don't swap back and forth. If the close hand blurs for a moment (up to 0.2 seconds),
  the one behind doesn't step in.
- **When playing,** sign with the hand nearer the camera. A sign made by the hand further back is ignored.
- **"Just playing" still learns from both hands,** because either one may be closer while you drum.

**Settings → Use both hands for signs** (off by default) makes the second hand part of the sign:

- A sign recorded with both hands in view needs both hands, their shapes and the distance between
  them. It may move too.
- One-handed signs you already have keep working, whatever the other hand is doing.
- Turn it off again and two-handed signs stay saved but don't fire. Training says so.
- Teach modifiers for two-handed signs on a two-handed sign. They aren't recognized across the two kinds.
- Kazoo can change this setting too, with the AI key.

## Training

**Recording a sign.** Press Record and do the sign once. The app sees whether your hand moved:

- It held still: the next prompts are today's (hold, tilt, raise and lower, with a stick).
- It moved: you repeat it a few times, then with a stick, then while drumming.

It says which it saw on the next prompt, so a wrong guess is easy to spot and cancel.
"Record more" continues in the same way.

**Recording a modifier.**

1. Press **+ Add modifier** on a sign and pick what it changes.
2. **Do it five times:** show the sign, hold a moment, make the move. If the sign itself moves, start where it ends.
3. **With a stick,** three times. You can skip this.
4. **Leave the sign as you normally would,** three times: show it, then drop your hand or go back to playing. The
   app learns that this is *not* the modifier.

Step 4 matters most. Dropping your hand after a sign is a move that starts on that sign, and you
do it after every chord.

**Then a plain answer,** as now, for example:

- "Recognized 8 of 8. Dropping your hand doesn't set it off."
- "Ends like *IV*, which is already a sign. Going from I to IV could be read as this modifier. Add a turn or a lift."
- "Looks like *minor*. Make one of them more different."

## How it stays safe while drumming

A modifier is only listened for on a hand that has *just shown* a sign that has one. Drumming
hands don't show signs, so ordinary strokes can't set one off. This is stronger protection than
moving signs have.

For the same reason, a modifier compares how the hand *changes*, not its exact shape. That is what
lets one turn work on one finger (I) and on two fingers (II).

**Knobs.** Turning or raising a held chord also moves a knob. When a modifier fires, the knobs go
back to where they were before the move.

## Known limits

- **Not tested on real hands.** Automated tests use generated hands. Movement is still
  waiting for the kit recordings in phase 1 of the earlier plan.
- **Changing from chord I to chord IV is itself a move.** If a modifier is exactly that change, the
  two can't be told apart. The app warns, and the modifier needs something extra.
- **Knobs stop following the hand after a modifier** until you show a sign again.
- **Kazoo can add, change and remove modifiers** in Train, but you still record the move yourself.

## Later, without redesign

Inversions, volume and octave are new entries in "what a modifier can do". So is half time for
rhythms, once the rhythm player supports it.

## Code changes

| Where | Change |
|---|---|
| `core/signs/types.ts` | A sign can hold `modifiers`: what it changes, its takes, its "leaving" takes, and whether it is shared |
| `core/signs/modifiers.ts` (new) | Which modifiers apply to a sign, and what a modified sign does |
| `core/music/theory.ts`, `core/midi/engine.ts` | The changed chords, and the scale the bass and arpeggio use |
| `core/signs/motion/` | Compare the change in hand shape; remember the sign each hand just showed; recognize modifiers from it |
| `core/signs/recording.ts`, `motion/recording.ts` | One recording that works out still or moving; the modifier recording |
| `core/vocab/vocabulary.ts` | Modifiers saved and loaded with the signs; older files load unchanged |
| `Bandmate.ts`, `bandmate/playing.ts` (new) | Pass modified signs to the existing `runIntent`; what each stop silences and what comes back |
| `core/signs/hands.ts` (new) | Keeps to the closest hand; joins both hands when the setting is on |
| `TrainPanel.tsx`, new `Modifiers.tsx` | The three buttons and the modifier list |
