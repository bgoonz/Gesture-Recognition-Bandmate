# Bandmate app (React + TypeScript)

The performance app: webcam → hand signs you teach → chords, drones, rhythms and knobs → MIDI to Logic Pro (and an in-browser synth).

```powershell
cd app
npm install
npm run dev      # http://127.0.0.1:5174
npm test         # unit tests for src/core
npm run lint
npm run build
npm run check-tempo  # how well the tempo follows recorded drummers (scripts/check-tempo.ts says what to download)
npm run e2e       # Playwright smoke test (once: npx playwright install chromium)
npm run replay-hands -- test.json   # how well signs were caught in a recording of hands (--demo: a drawn hand)
npm run soak      # 30 minutes of playing by itself: memory, late notes, stuck notes
```

Chrome or Edge (Web MIDI, speech). `npm run dev`/`build` first run `scripts/fetch-assets.mjs`, which puts the MediaPipe wasm, the hand model, the grand piano samples and the speech models for Kazoo's own hearing (48 MB) in `public/` so the app works offline (without the samples the keys use an electric piano sound; without the speech models Kazoo's own hearing can't be turned on). The recorded drums, bass and electric piano are in the repo, in `public/sounds/band/`, with their licences in `LICENSES.md` there.

## Layout

| Folder | What | Rules |
|---|---|---|
| `src/core/` | Pure logic: theory, MIDI contract + engine, clocks (app clock, Logic MIDI clock, tap tempo), the scheduler, sign features/classifier/gate/recording, the replay of recorded hands, the health light's rules, the rehearsal log, hearing the drummer (`drummer/`: hits, taught sounds, tempo following), rhythms, vocabularies, AI tools/router/assistant, settings, log ring buffer | No DOM. Unit-tested (`*.test.ts`). |
| `src/services/` | Browser APIs: camera, hand tracking (behind the `VisionService` interface), Tone.js synth, Web MIDI, the worker tick, speech, Kazoo's own hearing (`hearing/`), OpenRouter, storage | Thin wrappers, no app logic. |
| `src/bandmate/` | `Bandmate` runtime: wires core + services, owns the frame loop and real-time state, publishes to the store. `aiTools.ts` runs Kazoo's tool calls. | The only writer of the store. |
| `src/bandmate/training.ts` | What surrounds a recording: beeps and spoken prompts, "now show it to me", the first run. The recorders are in `src/core/signs`; `handsFree.ts` wraps them all, so they wait for a hand. | |
| `src/state/` | Zustand stores: `store.ts` is what the UI shows; `live.ts` holds per-frame values (dwell progress, knob meters, beat lights) that components read with `useLive` (refs, no re-render). | Never put per-frame data in React state. |
| `recordings/` | Hands recorded with "Test my signs", replayed by `npm test`. | Hand positions only, never pictures. |
| `src/components/` | React UI. Components read the store and call `Bandmate` methods. | No business logic. |

## When something goes wrong

The light in the corner of the video is green, amber or red. H opens the numbers behind it, with "Save diagnostics". Settings has the log of each rehearsal, and "Test my signs". All of it stays in the browser until it is saved to a file.
## Sound on this computer

`services/browserSynth.ts` plays the notes when Logic doesn't. "Recorded instruments" in Settings (on by default) swaps the synth's drums, bass and riffs for the recordings that `services/bandSounds.ts` lists. They load after the app has started, and the synth plays until then or if they can't be loaded. To add a recording, put the file in `public/sounds/band/`, list it in `bandSounds.ts` and credit it in `LICENSES.md`.

## Timing

All musical timing goes through one `Scheduler` (`src/core/scheduler`). Quantized chord and drone changes and the rhythm patterns are sent 150 ms before they sound with Web MIDI timestamps, so they land on the bar even if the browser is busy; nothing makes sound from a bare `setTimeout`. The scheduler ticks from a Worker (`services/ticker.ts`), so it keeps running when the window is hidden behind Logic. Hand signs do pause then (the browser stops sending camera frames), and the page shows a one-line note. Panic is sent twice (now, and after the queued look-ahead has played) and also on `pagehide`. `Bandmate.dispose()` releases notes, timers, listeners, camera and audio.

With "Mute browser sound" on and the MIDI port open, the browser synth is suspended completely.

If Logic's clock goes silent mid-song, `ClockRouter` carries on with the app's clock at the same beat and tempo, and hands back when the ticks return. The timing nudge shifts timestamps on their way out, never the beat.

Listening to the drummer (`src/core/drummer`, off by default) runs in an audio worklet (`services/drumListener.worklet.ts`), which gets the microphone and the app's own sound and passes on only hits. See `docs/plans/drum-triggers-plan.md`.

The installed app ([`../desktop`](../desktop/README.md)) is this same code in a window. `src/services/native/` is its MIDI, and `src/services/platform.ts` says which of the two is running.

## Offline and updates

`npm run build` also writes `dist/sw.js` (`build/offline.ts`), a service worker with a list of every file in the build, except the speech models of Kazoo's own hearing, which are kept once that is turned on. It keeps them on the computer (`src/core/offline/shelf.ts`). A new version is downloaded beside the one in use and waits until the player presses “New version: update”, offered only before Start. On `localhost` and `127.0.0.1` the page itself comes from the server while it runs, so an old build never hides the one you are working on. There is no service worker in `npm run dev`, nor in the installed app, which has all its files inside.

## Accounts

The app needs no server. An optional one, in [`../server/`](../server/README.md), adds sign-in, signs that follow you between computers, and the AI without a key. It is used only when `VITE_BANDMATE_SERVER` is set at build time; `npm run dev:accounts` tries it locally. What to do about each saved item is decided in `src/core/sync`, and `src/bandmate/account.ts` makes sure none of it happens while playing.

MIDI contract: `src/core/midi/contract.ts`, documented in `docs/integrations/logic-integration.md`.
