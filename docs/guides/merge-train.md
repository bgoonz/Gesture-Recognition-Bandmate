# Merge train

Several threads work on Bandmate at the same time. Instead of each change running the full
test suite and deploying by itself, finished branches wait for a train: they are merged
together, the full suite runs once on the result, and the whole set lands on `main` in one go.
One push then means one deploy.

Everything happens on this PC, up to the push at the end, which is a separate step.

```powershell
node scripts/merge-train/cli.mjs status
```

Run it from any folder of the repo, including a worktree. The commands are `status`, `ready`,
`unready`, `run` and `land`.

## If you are building a feature

1. Work on your own branch, in your own worktree under `.worktrees/`.
2. While you work, run only what your change needs: `npm run typecheck`, and the unit tests for
   the files you touched (`npx vitest run src/core/music`, for example). Leave the full suite and
   the browser tests to the train, unless your change is to the browser tests or you need one to
   check your work.
3. When it is finished and committed, mark it: `node scripts/merge-train/cli.mjs ready`.
   That marks the latest commit. If you commit more, mark it again.
4. Don't merge into `main` or push `main` yourself.

If your branch is **held**, `status` says why:

- **Conflicts:** merge the current `main` into your branch, resolve them, and mark it ready again.
  If it conflicted with another branch on the same train, wait until that one has landed.
- **A check failed:** the log path is in the message. If it says "together with" other branches,
  your branch may be fine alone, so merge `main` once they have landed and test there.

## If you are running the train

One agent does this at a time (a lock makes sure of it).

1. **Gather.** `status` lists what is ready, and which branches are still being worked on. Leave
   when everything expected soon is ready. Don't keep finished work waiting for a branch that is
   nowhere near done: it can take the next train.
2. **Run.** `run` merges the ready branches onto `main` in `.worktrees/train`, in the order they
   were marked, and tests the result. Nobody else's files or branches are touched.
   While the app is early and breaking the live site is acceptable, `run --skip-browser-tests` lands
   sooner: run the browser tests afterwards (`npm run e2e` in `app/`) and pass on what fails.
3. **Land.** `land` moves local `main` to exactly what was tested. It refuses if code on
   `main` has changed since (run again; new documentation is fine), or if uncommitted work in the main folder is in the way.
4. **Tell people.** Let the threads know what landed and what was held, and why. Delete landed
   branches only if their threads are finished with them.
5. **Publish.** Push `main` once per train, after it has landed: `git push origin main`. That updates
   the live site (see [hosting-plan.md](../plans/hosting-plan.md)). Bryan has said finished work can go out
   without asking. Never force-push `main`.

## When something goes wrong

| What happens | What the train does |
| --- | --- |
| A branch conflicts with `main` or with a branch ahead of it | Leaves it behind with the names of the files; the rest carry on |
| The combined suite fails | Tries the failed check once more. If it still fails, it reruns only that check on parts of the set, halving each time, until it finds the first branch that breaks it. That branch is held and the rest get a full run without it |
| Two branches pass alone but fail together | Holds the later one, and says which branches it was with |
| `main` fails without any of the branches | Stops and blames nobody. Fix `main` first |
| A check fails, then passes on the same code | Carries on, and reports the check as unreliable. Fix those tests: they hide real failures |

So one bad branch costs a few partial reruns, never everyone else's place on the train.

## What the full suite is

Lint, unit tests and the build (which includes the type check) run side by side, then the browser
tests run alone because they are sensitive to timing. Everything else gives way to the app
and whatever else is open, but the browser tests need normal priority. On a busy PC they fail at
random, so start a train when nobody is playing or measuring sound and few other threads are testing. Each run uses its own port, set through
`BANDMATE_PORT`, so it can't test the code of a dev server that is already open on 5174. The list
is `STAGES` in [`scripts/merge-train/lib/checks.mjs`](../../scripts/merge-train/lib/checks.mjs).

The first run installs packages in `.worktrees/train`, which takes a few minutes. Later runs
only do that when `package-lock.json` changes. Logs and the list of ready branches are kept in
`.git/merge-train`, shared by all worktrees and never committed.
