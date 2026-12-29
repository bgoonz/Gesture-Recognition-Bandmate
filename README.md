# Gesture Recognition Bandmate

A drummer teaches a webcam a few hand signs; the bandmate then plays chords, drones, rhythms and knobs over MIDI (to Logic Pro on the drummer's Mac) and through an in-browser synth.

Live site: https://gesture-bandmate.pages.dev (Chrome or Edge). Every push to `main` updates it; see [docs/plans/hosting-plan.md](docs/plans/hosting-plan.md).

## The app: `app/`

React + TypeScript. Start here.

```powershell
cd app
npm install
npm run dev      # then open http://127.0.0.1:5174/ in Chrome or Edge
```

Other scripts (all run in `app/`): `npm run typecheck`, `npm run lint`, `npm test` (unit tests), `npm run build`, `npm run e2e` (Playwright smoke test; the first time, run `npx playwright install chromium`). Layer rules and folder layout: [app/README.md](app/README.md).

## The installed app: `desktop/`

The same app for Mac and Windows, with native MIDI. See [desktop/README.md](desktop/README.md).

## Docs

- [docs/user-manual/](docs/user-manual/README.md): for the drummer (setup, training, playing, Logic, troubleshooting).
- [docs/README.md](docs/README.md): research notes and plans, including the [Logic Pro integration and MIDI contract](docs/integrations/logic-integration.md).

## License

Bandmate is free software under the [GNU Affero General Public License](LICENSE), version 3 or later. It includes [Strudel](https://strudel.cc), which has the same license, for Kazoo's patterns.
