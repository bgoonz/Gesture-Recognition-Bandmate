# Bandmate app (React + TypeScript)

The performance app: webcam → hand signs you teach → chords, drones, rhythms and knobs → MIDI to Logic Pro (and an in-browser synth).

```powershell
cd app
npm install
npm run dev      # http://127.0.0.1:5174 (same origin as the legacy `tools/gesture-test` page, so saved signs/settings carry over)
npm test         # unit tests for src/core
npm run lint
npm run build
npm run e2e       # Playwright smoke test (once: npx playwright install chromium)
```

Chrome or Edge (Web MIDI, speech). `npm run dev`/`build` first run `scripts/fetch-assets.mjs`, which puts the MediaPipe wasm, the hand model and the grand piano samples in `public/` so the app works offline (without the samples the keys use an electric piano sound).

## Layout

| Folder | What | Rules |
|---|---|---|
| `src/core/` | Pure logic: theory, MIDI contract + engine, clocks (app clock, Logic MIDI clock, tap tempo), sign features/classifier/gate/recording, rhythms, vocabularies, AI tools/router/assistant, settings | No DOM. Unit-tested (`*.test.ts`). |
| `src/services/` | Browser APIs: camera, MediaPipe hand tracker, Tone.js synth, Web MIDI, speech, OpenRouter, storage | Thin wrappers, no app logic. |
| `src/bandmate/` | `Bandmate` runtime: wires core + services, owns the frame loop and real-time state, publishes to the store. `aiTools.ts` runs Kazoo's tool calls. | The only writer of the store. |
| `src/state/` | Zustand store: what the UI shows. | |
| `src/components/` | React UI. Components read the store and call `Bandmate` methods. | No business logic. |

There is no server; if one is needed later (e.g. to hold the OpenRouter key), add it as a sibling `server/` package.

MIDI contract: `src/core/midi/contract.ts`, documented in `docs/logic-integration.md`.
