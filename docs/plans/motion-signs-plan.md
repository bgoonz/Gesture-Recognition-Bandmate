# Motion signs plan

Status: written 2026-12-21 against the `kazoo` branch at `f2777ad`. A first version of
phases 2 to 4 is on the `motion-signs` branch (recognizer, training, playing), not yet tried
with a camera at the kit. `npm run check-movements -- <vocabulary file>` runs phase 1's
offline check on a saved vocabulary: its movement takes and its "Just playing" recording.

Dec 29, 2026: phase 1's recording can now be made in the app. Settings, **Test my signs**: play for a
minute, then make each movement when the screen calls it. Movements that haven't been taught can be
typed in; the first half of their takes teaches them and the second half tests them. It reports
hits, misses and false triggers, and the file can be replayed with `npm run replay-hands` (add
`--learn 3,5,8` to see how many takes are needed). It works with bare hands at a laptop: "playing"
is then air drumming. Only tried with computer-drawn hands so far, so whether movements work at a
kit is still open. One finding from those: a movement that ends on a shape that is itself a
held sign also fires that sign, about a quarter of a second later.

**Goal.** Let a sign be a movement (a flick, a circle, a hand opening) as well as a held
shape. The drummer teaches it by doing it, and playing with it takes no more thought than
the held signs do today.

## Recommendation

1. **One movement is one sign.** No "compound" prefix sign and no separate two-pose feature.
2. **Recognize movements with dynamic time warping (DTW)** against the drummer's own
   recorded takes. It is the moving equivalent of the nearest-neighbour matching we already use.
3. **A motion sign is another way to show a sign**, stored next to its held shapes. It can
   be the only way, or a synonym of a held one.
4. **One rule, checked during training:** a motion sign must not begin by holding a shape
   that is already a sign. The app checks this; the drummer doesn't have to remember it.
5. **Test with real drumming before building the interface.** Whether a webcam follows a fast
   hand at the kit is the biggest unknown, and no algorithm choice fixes it if it can't.

## What exists today

| Piece | Now | Effect on motion signs |
|---|---|---|
| Hand features (`core/signs/features.ts`) | 63 numbers per frame, with position, size and roll removed | A swipe looks like a still hand. Movement needs its own features |
| Matching (`classifier.ts`) | Nearest neighbour, a limit per sign from its own samples, and a clear lead over the runner-up | Same ideas carry over |
| Motion filter (`Bandmate.recognize`) | Hands faster than 3 palm lengths per second are ignored | Good for held signs; motion signs need a separate path |
| Hold (`gate.ts`) | 200 ms hold, 300 ms cooldown, 300 ms release | Held signs keep this unchanged |
| "Just playing" (`recording.ts`) | 30 s of hand shapes, saved without time or order | Must be recorded again as movement |
| Hand identity (`MotionMeter`) | Matched to the nearest hand in the previous frame only | Needs tracks that survive a lost frame |
| Timing (`scheduler.ts`) | Next bar, next beat, or right away | No change needed |

**The app's default is "right away", not "next bar"** (`quant: "none"` in
`core/settings.ts`). Also, if the clock isn't running (for example Logic is stopped), a
next-bar change happens right away. So motion signs must be safe in immediate mode, whatever
the setting says.

## How it plays

The drummer makes the movement once. The app plays the sign, or does nothing. There is
nothing to arm, no order to remember and no new thing to watch: the same check mark appears
as for a held sign.

- **Next bar:** the change lands on the next bar line, as now. Finish the movement too late
  and it lands one bar later.
- **Right away:** the change happens just after the movement *ends*. It never fires halfway,
  because a guess partway through is where wrong chords come from.

### How late can you start?

Time from starting the sign to the app being ready, assuming about 80 ms for camera and
tracking, 70 ms to confirm a movement has ended, and the scheduler's 60 ms head start.
These are estimates to replace with measurements.

| Sign | Total | 90 BPM | 120 BPM | 160 BPM | 200 BPM |
|---|---|---|---|---|---|
| Held shape (200 ms hold) | 340 ms | 0.5 beats | 0.7 | 0.9 | 1.1 |
| Half-second movement | 710 ms | 1.1 beats | 1.4 | 1.9 | 2.4 |
| Two held poses (200 + 250 to change + 200 ms) | 790 ms | 1.2 beats | 1.6 | 2.1 | 2.6 |

A 4/4 bar leaves room for a movement at all of these tempos, which confirms Bryan's point
that next-bar mode buys time. In immediate mode a half-second movement sounds about 650 ms
after it starts, so held shapes stay the better choice for anything that must be instant.

## Which approach

### Compared with other sign styles

| Style | Thinking while drumming | Works in immediate mode | Verdict |
|---|---|---|---|
| Held shape | Lowest | Yes, fastest | Keep as the default |
| **One movement** | Low: one learned action | Yes, if it doesn't start on a held sign | **Build** |
| Two poses in a row | Higher: two shapes, an order and a pause | Only if the first pose isn't a sign | No separate feature |
| "Compound" prefix, then a sign | Highest: a mode to enter and remember | Yes | No. It is an arm sign, already ruled out in [feature-ideas.md](feature-ideas.md) (A6) |

Two poses still work without extra code. "Fist, then open hand" taught as one movement is
just a motion sign, and the drummer does it as one gesture instead of two timed holds.

### Compared with other algorithms

| Option | For | Against | Verdict |
|---|---|---|---|
| **DTW, nearest take** | Learns instantly from a few takes; copes with uneven speed; gives a distance, so "not close to anything" is easy | Needs good negatives; compares whole movements | **Use** |
| Same comparison, no warping | Simplest | Weaker when timing varies inside the movement | Free baseline: DTW with the warp set to 0. If it does as well, ship it |
| SPRING or Machete (find movements in a stream) | Very cheap, no fixed windows | More to build; helps only if finding start and end is the problem | Fallback |
| Gesture Variation Follower | Follows a movement as it happens, from one example | Early guesses are riskier; more complex | Later, if a movement should *control* sound |
| Small neural net (GRU, 1D CNN) | Can win with lots of data | Needs far more takes and a training step | No |
| Hand-written rules ("moved left") | Fast | Not teachable, and we have no built-in signs | No |

What the research says, and its limits:

- [Jackknife](https://par.nsf.gov/servlets/purl/10026269) (DTW) reached 99% with *one* take
  per gesture from the same person on pre-cut Kinect data. On a continuous Leap Motion
  stream with two takes, it scored about 94% (F1) over 8 gestures. A check against 140
  templates averaged under 0.4 ms on a laptop.
- An [earlier DTW study on musical gestures](https://www.nime.org/proceedings/2011/nime2011_337.pdf)
  needed more: 75% with 3 examples, 92% with 20, and it advises at least 11. In a continuous
  stream, its best result was 84%, mostly from misses.
- [Taranta et al. 2022](https://www.cs.ucf.edu/~jjl/pubs/Taranta2022.pdf) argue, as we do,
  that a false trigger costs more than a miss.
- [SPRING](https://www.dm.sanken.osaka-u.ac.jp/~yasushi/publications/spring.pdf) and
  [Machete](https://cs.ucf.edu/icerc/isuelab/publications/pubs/Machete-final.pdf) are the
  stream-search fallbacks. [GVF](https://eprints-gro.gold.ac.uk/10541/1/gvf_tiis_si.pdf) is
  the follower.

None of these tested a webcam pointed at a drummer. Treat the figures as a reason to try
DTW, not as a forecast.

**Write our own DTW.** It is a small function. Jackknife's published code is licensed for
[non-commercial academic research only](https://github.com/ISUE/Jackknife), and there is a
[US patent](https://image-ppubs.uspto.gov/dirsearch-public/print/downloadPdf/10133949) on
generating synthetic gesture data. We need neither, because we have real drumming to use as
the negative examples.

## How recognition works

1. **Follow each hand.** Keep a track per hand with about 2 seconds of history. Bridge gaps of
   up to about 120 ms, and settle left/right by majority, since a blurred frame can flip it.
2. **Describe the movement.** Nine numbers per frame: palm position across and up (in palm
   lengths, from where the movement began), roll, apparent size (towards the camera), and how
   far each of the five fingertips is from the palm. This covers paths, twists and
   opening or closing the hand. Left hands are mirrored, as now.
3. **Compare.** On each frame, take the stretch ending now at about 0.7, 1 and 1.4 times the
   length of each take, resample it to 16 points, and find the DTW distance with a narrow warp.
   Skip all of it if neither the hand's position nor its shape is changing.
4. **Decide.** Fire when the best sign is inside its limit, clearly ahead of the runner-up,
   and has stopped improving for two frames.
5. **Settle.** After firing, ignore the hand until it pauses or leaves, so the return trip
   doesn't count as another sign. The shape it ends on doesn't fire either.

Held signs keep their current path. Both feed one shared cooldown, then the existing
`runIntent`, so quantizing, Kazoo and Logic need no changes.

**Mirroring:** a swipe to the right with the right hand equals a swipe to the left with the
left hand (both go "outwards"). Training should say so.

**Knobs:** moving the hand while holding the chord sign that is playing already controls
sound. The start-shape rule keeps those moves from being read as motion signs.

## Keeping drumming from triggering

A drum stroke *is* a fast movement, so this is the hard part. The layers, strongest first:

1. **Real drumming as the test.** "Just playing" is recorded as continuous movement, for
   2 minutes when motion signs are used, including fills, cymbal reaches and stick twirls. Each
   sign's limit is then tightened until it fires **zero** times across that recording. If
   that makes the sign miss its own takes, training says it is too close to drumming.
2. **Hand shape counts.** The fingers must match throughout, so a gripping hand following the
   same path doesn't pass.
3. **Limit and lead**, as for held signs. When unsure, do nothing.
4. **Size and length.** Reject movements much smaller, shorter or longer than the takes.
5. **Cooldown and settling**, as above.
6. **Only if needed: reject repetition.** Strokes repeat; a sign happens once. If the previous
   half second looks the same, ignore it.

An on-screen zone (F3 in feature-ideas) stays in reserve, because it gives the drummer
something to aim for.

## Training

Everything is taught by the drummer. There are no built-in movements. Training takes a little
longer so that playing stays simple.

1. **+ New sign**, name it, choose what it plays, as now. Then choose **Hold it** or **Move it**.
2. **Do it 8 times.** "Ready… go", once per take. The app trims each take to the movement.
   Five plain, then three with a stick (can be skipped).
3. **Do it while playing.** Play a groove and throw the sign in when the screen flashes, 4 times.
   This captures how it really looks between hits.
4. **Get a plain answer**, not a score:
   - "Recognized 12 of 12. Never set off by your drumming."
   - "Starts like *Fist*, which is already a sign. Begin with another shape."
   - "Looks like *Swipe out* backwards, so its wind-up could set that off."
   - "Your drumming would have set this off 3 times. Try a bigger movement or an open hand."

"Recognized" is tested by leaving each take out in turn. The number of takes is a starting
guess between the two studies above; the first phase should settle it.

**Synonyms** work as they do now: "+ synonym" also offers Hold it or Move it, so chord IV can
be a peace sign *or* a flick.

**Advice for the manual:** use held signs for chords you change often, and motion signs for a
few bigger moments (stop, next section, drone). Good movements are bold, open-handed and unlike
a stroke.

### The start-shape rule

A sign that fires after 200 ms would go off before a movement beginning with the same held
shape. Passing through that shape is fine; pausing on it is not.

Next-bar mode could allow it by waiting to see if a movement follows. I recommend **not** doing
that in the first version: the same signs should work in every mode, and next-bar mode turns
into immediate mode when the clock stops. If the drummer runs out of shapes, add it later. It
would mean holding back a sign until just before the bar, for those signs only.

## Code changes, when we build it

| Where | Change |
|---|---|
| `core/signs/types.ts` | A variant is either a held shape (`samples`) or a movement (`takes`: timed frames). Just playing also gets movement streams |
| `core/signs/tracks.ts` (new) | Hand tracks with history; replaces the matching inside `MotionMeter` |
| `core/signs/motionFeatures.ts` (new) | The nine numbers, trimming and resampling |
| `core/signs/dtw.ts` (new) | Pure distance function |
| `core/signs/motionClassifier.ts` (new) | Limits, lead, and the check against drumming |
| `core/signs/checks.ts` (new) | Training answers: start shape, look-alikes, drumming |
| `core/signs/recording.ts` | Take-by-take recording |
| `core/vocab/vocabulary.ts` | File version 4; version 3 files load unchanged as held shapes |
| `Bandmate.ts` | Ask both recognizers, share one cooldown. No recognition logic here |
| `TrainPanel.tsx` | Hold it / Move it, and the plain answers |

Only landmark numbers are saved, never video. Everything runs on the drummer's computer. Two
minutes of two-hand movement should come to a few hundred kilobytes, which fits
easily where signs are already saved (IndexedDB).

## Phases

1. **Find out if it can work.** Record landmark streams at the real kit: 2 minutes of drumming
   and about 6 candidate movements, 20 times each, with and without a stick, at 30 and 60 fps
   if the camera allows. Replay them offline through a small DTW script. Measure lost frames
   during movements, hits, false triggers, and how many takes are needed.
   **Go on only if** at least 4 movements reach 90% with no false triggers in the drumming.
   If the camera loses the hand, try more light and 60 fps before changing the algorithm.
2. **Recognizer.** Tracks, features, DTW and limits as pure code, with the phase 1 recordings as
   automated tests.
3. **Training.** Move it, the new Just playing, the checks, the file version.
4. **Playing.** Connect it to `runIntent`, off unless the vocabulary has a motion sign. Accept it
   after a 5-minute jam with no false triggers and at least 9 of 10 signs caught.
5. **Only if wanted.** Start shapes shared with held signs in next-bar mode, stream search,
   movements that control sound.

## Questions for Bryan

1. **Should "next bar" become the default?** I recommend yes: it hides recognition time and
   lands changes musically. This is separate from motion signs.
2. **Which movements would the drummer want first?** Three or four real ones make phase 1 a
   fair test.
3. **Who can record phase 1 at a kit**, with the camera where it would sit on stage?
