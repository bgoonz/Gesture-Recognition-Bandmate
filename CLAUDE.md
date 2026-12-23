# Project notes for Claude

## Docs

Docs live in category folders under `docs/`, never directly in `docs/`. New plans go in `docs/plans/`.
`docs/README.md` says what each folder is for: add a line there for every new doc.

## User manual

`docs/user-manual/` is the drummer's manual (markdown plus screenshots in `images/`).
It is updated **once a week in one batch**, not on every change: see
`docs/user-manual/MAINTAINING.md` for the steps and the screenshot script.
Individual changes don't need to touch the manual, but nothing a player would notice
should go more than a week undocumented. Planned features appear only in clearly
marked "Coming later" notes.

## Merging

Finished branches land on `main` together, by merge train: see `docs/guides/merge-train.md`.
Work on a branch in your own worktree, run only the checks your change needs, then mark it with
`node scripts/merge-train/cli.mjs ready`. The train runs the full suite once for the whole set.
Don't merge to `main` or push it yourself: whoever runs the train does that, once per set, and the push
updates the live site.
