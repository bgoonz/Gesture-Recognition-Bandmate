# All the new branches in one app

Dec 29, 2026. The branch `all-together` merges eleven feature branches and `bug-fixes` on top of `main` (891d399), to try them as one app and to find where they clash. It is for testing.

## Order for `main`

1. `bug-fixes`: small, and it repairs what is already live.
2. `performance-view`, `easier-training`, `sign-editor`: they reshape the Play and Train screens, and the rest sits on them.
3. `gig-ready`, then `diagnostics`: both change the clock and what is sent out.
4. `looper-chords`, `drum-triggers`
5. `recorded-sounds`, `kazoo-hearing`
6. `accounts-server`, `desktop-app`: optional extras, which touch the least of what is played.

Every conflict in this order is already settled on `all-together`. Merging that branch as a whole gives the same result without settling them again.

## Clashes and how they were settled

| Where | Clash | Settled |
|---|---|---|
| Play | Several branches added buttons and messages to the old screen | The large view of `performance-view` stays as it was. It gained the "Loop" light and the loop's bars. Buttons are under Details, and warnings go into its one list of problems, where only the serious ones interrupt |
| First run and soundcheck | Both take over the screen, as Play does | One at a time: first run, then soundcheck, then Play |
| Train | `sign-editor` rebuilt the editor that others added to | The new editor has the recording advice of `easier-training`. Chords and drum hits use its way of choosing an action |
| Sending notes | `gig-ready`, `diagnostics`, `drum-triggers` and `bug-fixes` all changed the one place notes go out | The nudge first, then the order of notes, then the health check. What the microphone hears is corrected for the nudge |
| Foot switches and drum pads | A pedal could also count as a drum hit | A chosen switch is never a hit |
| MIDI in the installed app | It listened to one input at a time, so a foot switch would have cut off Logic's clock | It listens to as many as are needed |
| Health light | It reported loop notes as stuck, and lost its clock measurement | It knows the loop's notes, and measures `gig-ready`'s clock |
| Working offline | It would have downloaded 48 MB of speech models for everyone | They are fetched only when Kazoo's own hearing is turned on |
| Accounts | Microphone, foot switches, nudge and similar settings would have followed the player to other computers | They stay on each computer. Changes from the account also wait for the soundcheck and the first run |
| AI cost | Two ways of counting it | One, which also counts requests made through an account |
| Installed app | Newer branches asked "Are you sure?" in a way a Mac window ignores | All of them use `services/askFirst.ts` |

## Not carried between computers

Taught drum hits and the phrases Kazoo learned are not part of an account yet.

## Known

- The browser test of Kazoo's own hearing sometimes misses the final "Kazoo, stop". It does so on `kazoo-hearing` alone too.
- The installed app was compiled on Linux but not run. Its window test was not run either.
