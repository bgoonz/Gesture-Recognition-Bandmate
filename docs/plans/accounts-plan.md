# Accounts plan

Written December 29, 2026. **Built on the branch `accounts-server`, not turned on.** It covers the server in the [partner access plan](partner-access-plan.md) and Stage 2 of the [hosting plan](hosting-plan.md). Trying it and turning it on: [server/README.md](../../server/README.md).

## What was decided

| Question | Choice | Why |
|---|---|---|
| Supabase, or the server's own storage? | The server's own: a small SQLite database per person ([Durable Objects](https://developers.cloudflare.com/durable-objects/)) | The server is needed for the AI key anyway. Supabase would add a second account, a second sign-in system and access rules to get right. This adds nothing to set up |
| Cloudflare's shared database (D1), or one per person? | One per person | A row there holds 2 MB, and a well-trained sign set can be larger. One per person also keeps people apart, and counts AI requests exactly |
| GitHub, Google or an email link? | GitHub | The partner plan's choice, and newer than the hosting plan's. No passwords and no email service |
| Does the partner still need a capped key? | Until this is turned on, yes | That plan's advice stands for now. A key pasted into Settings always comes first |
| Save everything at once, or in pieces? | In pieces: each sign set, section and kept part, and the settings | A change to one thing on each computer isn't a conflict |
| When the same thing changed on two computers? | Keep both | Recording signs takes effort, so nothing is thrown away, and no question interrupts anyone |
| When does it save? | Never while playing or recording | Compressing a large sign set could delay a sign. There is no hurry |

## Left out

- **Sharing sign packs** with other people. The hosting plan marks it as optional.
- **A monthly limit per person.** There is one per minute and one per day, and the key's own monthly limit at OpenRouter covers the rest.
- **Deleting an account from the app.** Deleting the server deletes everything in it.
- **Older versions of what you saved.** "Save to file" is still the backup.
