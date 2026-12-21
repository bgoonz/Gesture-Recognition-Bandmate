# 08 · Open questions to talk through

## About the drummer and the gig
1. Will he sign **with a stick in hand**, or put a stick down / use the off hand?
2. Where can a camera go (on a stand in front, clipped to a cymbal stand, laptop on the
   side)? What's the lighting like where he plays?
3. Is a **foot pedal** acceptable as a confirm/arm button, or must it be hands only?
4. Does he play to a click / in-ears? Should the bandmate follow *him* (beat tracking) or
   should he follow *it* (click)?
5. What does he want to hear: a synth pad, organ, strings, bass, guitar-like drones?
   Through what (PA, his in-ears, a small speaker)?
6. Songs or jams? Fixed progressions per song (set list) or free improvisation?

## Product scope
7. Is the MVP "drone a chord in a fixed key" enough to be useful in a first jam?
8. Which signs matter first: numbers 1–7 for chord degrees? Stop? Next chord? Key change?
9. One hand or two-handed signs? Static only, or motion signs (wave, circle) too?
10. How important is a polished UI vs a functional rehearsal tool at first?

## Technical choices
11. ~~Browser-first vs Python + MIDI?~~ Browser front end + MIDI into Logic Pro
    (decided 2026-12-21; Ableton was the first pick the same day, then dropped).
12. ~~Sound from the app or a DAW?~~ Decided: Logic Pro on the drummer's Mac. Still open:
    his Logic version, which instruments he likes for pads, and whether he wants Logic to
    set the tempo or to be followed (see logic-integration.md section 4).
13. Target hardware: his laptop (Windows/Mac?), an iPad, a mini PC at the kit?
14. AI role: purely deterministic for now, with an LLM/Strudel "pattern author" as a later
    mode? Any interest in hosted generative audio (Lyria RealTime) given it needs internet?

## Licensing / sharing
15. Open-source this? (Strudel is AGPL, Surge XT GPL; Tone.js MIT, MediaPipe Apache-2.0.
    Choosing a license early avoids mixing problems.)
