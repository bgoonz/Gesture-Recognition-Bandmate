# Recorded hands

Recordings kept here are replayed by `npm test` (`src/core/replay/recordings.test.ts`), so a change
that makes recognition worse on real hands fails. They hold hand positions only, never pictures.

1. In the app: Settings, **Test my signs**, run a test, **Save the test to a file**.
2. See how it does: `npm run replay-hands -- path/to/the-file.json`
3. Keep it as a test: `npm run replay-hands -- path/to/the-file.json --keep swipe-at-the-kit`

`--keep` copies it here with today's result as the mark to stay above.
This repository is public: only keep recordings the player is happy to share.
