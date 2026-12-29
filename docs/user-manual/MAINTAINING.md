# Keeping this manual up to date

The manual has to keep up with the app, or it stops being trusted. The rule for this project:

> **The user manual is updated once a week, in one batch, covering everything that changed for the person playing.** Individual changes don't each have to touch the manual, so building stays fast, but nothing user-visible goes more than a week without being documented.

## The weekly update

1. **See what changed.** List the week's commits: `git log --since="1 week ago" --oneline`. Note anything a player would notice: new or renamed buttons, new signs or actions, changed defaults, new Kazoo commands, new error messages, setup steps.
2. **Update the chapters** that cover those things. Write for the drummer, not a developer: plain words, what to do, why it matters. Keep the performance chapters short; performance should never need much thought.
3. **Retake the screenshots** (below) and look at them. If a screen changed a lot, update the text around its picture too.
4. **Update the date** in the "Which version is this?" note in [README.md](README.md).
5. Commit as `User manual: weekly update (<date>)` and push.

Anything planned but not built goes only in a "Coming later" note, clearly marked, never as if it works.

## Retaking the screenshots

The script in [`screenshots/`](screenshots/) opens the app in Chrome with a **fake camera** (the green test picture), loads a demo set of signs made in code (so nobody has to record any), clicks through the app, and saves the pictures into [`images/`](images/), replacing the old ones under the same names.

```powershell
cd C:\MY-WEB-DEV\GestureRecognitionBandmate\app
npm run dev
```

Then, in a second terminal:

```powershell
cd C:\MY-WEB-DEV\GestureRecognitionBandmate\docs\user-manual\screenshots
npm install
npm run shots
```

It uses the Chrome installed on the computer (set `CHROME` to its path if it isn't in the usual Windows place) and `APP_URL` if the app isn't at http://127.0.0.1:5174. If a screen's layout changes, update its selectors in `shoot.mjs`.

| Picture | Shows | Used in |
|---|---|---|
| `01-first-open` | Before starting | Setup |
| `02-first-start-train` | First start: the Kazoo question, and Train with Just playing | Setup |
| `03-recording-guide` | The recording guide on the video | Training |
| `04-new-sign-editor` | A new sign being set up | Training |
| `05-sign-with-synonym` | A sign with two shapes | Training |
| `14-sign-sets` | Manage sets, with two sign sets | Training |
| `15-sign-with-modifier` | A sign with a modifier still to record | Training |
| `06-play` | Play mode, whole screen | README, Playing |
| `07-play-video-closeup` | The video with chord and knobs | Playing |
| `08-cheat-sheet` | The cheat sheet | Playing |
| `09-kazoo-listening` | The video with the big "Kazoo is listening…" badge | Kazoo |
| `09-kazoo-heard` | The video with "bring in the congas" and Kazoo's answer | Kazoo |
| `16-ask-kazoo` | Ask Kazoo with a drum layer and a saved section | Kazoo |
| `17-kazoo-log` | The Kazoo log | Kazoo |
| `10-midi-log` | The MIDI out log | Logic |
| `11-settings`, `12-settings-bottom` | Settings; the second with Exact numbers opened | Settings, Logic |
| `13-alert-camera-blocked` | A camera error | Troubleshooting |

A screenshot with a real hand in it (a sign being recognized, the green check) can't be made with the fake camera. Take those by hand when they're worth it, and save them in `images/` with a name that says what they show.
