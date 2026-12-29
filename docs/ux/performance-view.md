# The performance view

Dec 29, 2026. Built on the branch `performance-view`: items 1, 4, 5 and 14 of the
[usability research](ux-research.md), and "Play shows the workshop" from the
[usability review](usability-review.md).

## What Play shows

- **The chord**, as large as the window allows (about 210 px on a 1280 × 720 screen), with the next chord under it.
- **What just happened**, in a few words: "Congas in", "Drone off", "G". It compares what played before and after, so it is right for signs that do both. Kazoo's answers use the same place.
- **The beat**, with as many lights as the time signature has beats. The first one is square.
- **Seven parts**, each always in the same place: drone, drums, shaker, congas, bass, arpeggio, loop. A part that waits for the bar has a dashed outline, flashes on the beat and says "next bar" or "stopping".
- **A small camera picture**, uncropped, with a bar that fills while a sign is held.
- **The knob meters**, only while a hand is steering them.
- **Panic**, always in the top right corner.

**Details** opens the rest beside it: the sign table, test buttons, cheat sheet, logs, song controls and Settings.

## Problems, in three levels

| Level | Examples | In Play |
|---|---|---|
| The music is affected | Camera lost, hand tracking stopped, Logic not connected | A large red banner until it is fixed. Afterwards "Camera back", and "Show your chord again" if the chord was let go |
| It can wait | Signs not saved, Kazoo can't hear, the screen may turn off | A small number on Details, explained there under "After the song" |
| Just information | "Running. Camera 1280×720" | Only in Details |

The list is in `app/src/core/health/problems.ts`.

## Choices made where the plans were open

- **Details is closed on every visit.** A performer should never have to close it first.
- **Written percussion lights Drums**, because muting and loudness already treat the two as one.
- **Esc stays the emergency stop in full screen.** Chrome and Edge normally use Esc to leave full screen, so the app asks for the key while it fills the screen. Holding Esc leaves.
- **No sound on each sign**, as Bryan decided. The research's optional in-ear cue isn't built.
- **The screen is kept awake** whenever the camera is on, in Train too.

## Trying it with bare hands

1. Run the app, press Start, and switch to Play.
2. Step back to where a drummer would sit. Can you read the chord, what's next and which parts are on?
3. Show a rhythm sign twice. It should say "in", then "out".
4. Open Details, set changes to **Next bar**, and show it again. The part should flash until the bar.
5. Unplug the camera, or turn it off for this page in the address bar, then bring it back.
6. Press the full screen button, play a chord, and press Esc briefly. The music should stop and full screen should stay.
7. Without signs, the keys do the same: 1 to 7 for chords, D for the drone.

## Not checked yet

- Real hands, a real stage distance, and stage light or daylight.
- Step 6 in a real Chrome window: the automated test can't press the browser's own Esc.
- A real Logic connection being unplugged.
- The manual still shows the old Play screen. Its weekly batch needs new pictures, and the screenshot script has to open Details before it takes the cheat sheet and the MIDI log.
