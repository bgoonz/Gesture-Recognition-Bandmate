# Gesture Recognition Bandmate

A drummer teaches a webcam a few hand signs; the bandmate then plays chords, drones, rhythms and knobs over MIDI (to Logic Pro on the drummer's Mac) and through an in-browser synth.

## The app: `app/`

React + TypeScript. Start here.

```powershell
cd app
npm install
npm run dev      # then open http://127.0.0.1:5174/ in Chrome or Edge
```

Other scripts (all run in `app/`): `npm run typecheck`, `npm run lint`, `npm test` (unit tests), `npm run build`, `npm run e2e` (Playwright smoke test; the first time, run `npx playwright install chromium`). Layer rules and folder layout: [app/README.md](app/README.md).

## Legacy: `tools/gesture-test/`

The earlier plain-JavaScript version of the app. It is kept only until Bryan signs off on the React app and will then be deleted; do not add features to it. It shares `tools/midi-bridge/` (the MIDI engine and theory it imports) with the MIDI test page. To run it: see [tools/gesture-test/README.md](tools/gesture-test/README.md).

## Docs

- [docs/user-manual/](docs/user-manual/README.md): for the drummer (setup, training, playing, Logic, troubleshooting).
- [docs/README.md](docs/README.md): research notes and plans, including the [Logic Pro integration and MIDI contract](docs/logic-integration.md).
