# Bandmate server (optional)

A small [Cloudflare Worker](https://developers.cloudflare.com/workers/) that lets people sign in with GitHub, keeps their signs, sections and settings the same on every computer, and lets Kazoo use the AI without anyone holding the OpenRouter key.

**It is not running anywhere yet, and the app doesn't need it.** Without a server address, the app is exactly what it was: no sign-in, and your own key in Settings. With one, playing still never waits for it.

## Try it on this computer

No accounts, keys or money: GitHub and OpenRouter are stand-ins, and what you save stays in `server/.wrangler/`. In one terminal:

```powershell
cd server
npm install
npm run dev
```

And in another:

```powershell
cd app
npm install
npm run dev:accounts
```

Open http://127.0.0.1:5174, then Settings, **Sign in with GitHub**. Continue as `demo-drummer` or `demo-partner`; `demo-stranger` isn't on the list and is turned away. To play a second computer, open the same address in another browser. Whatever you ask Kazoo's stand-in AI, it turns up the intensity.

This is the address the app always has on your computer, so the signs you see are your real ones, and the changes you make are too. Save them to a file first (Train, "Save to file") if you want to be careful, or try it in another browser. **Sign out in Settings when you are done.**

## What you have to set up to turn it on

About 20 minutes, once. Only you can do these: they need your accounts.

1. **A Cloudflare login on your computer.** In `server/`, run `npx wrangler login`. It's the account that already hosts the site.
2. **The server's address.** It will be `https://bandmate-server.<your-subdomain>.workers.dev`. The subdomain is shown in the Cloudflare dashboard under Workers & Pages.
3. **A GitHub OAuth app**, at [github.com/settings/developers](https://github.com/settings/developers), "New OAuth App":
   - Homepage: `https://gesture-bandmate.pages.dev`
   - Authorization callback URL: the server's address, followed by `/auth/callback`
   - Leave wildcard matching off if it asks. Then generate a client secret.
4. **An OpenRouter key used only by this server**, with a monthly limit. That limit is the backstop if everything else fails.
5. **The four secrets.** Each command asks for the value, so it never lands in a file or in your terminal's history:

   ```powershell
   npx wrangler secret put GITHUB_CLIENT_ID
   npx wrangler secret put GITHUB_CLIENT_SECRET
   npx wrangler secret put OPENROUTER_API_KEY
   npx wrangler secret put ALLOWED_GITHUB_IDS
   ```

   `ALLOWED_GITHUB_IDS` is the list of people: GitHub account numbers with commas between them. Find someone's number at `https://api.github.com/users/<their name>`, next to `"id"`. Until it is set, nobody can sign in.
6. **Publish it:** `npx wrangler deploy`. Do this by hand. If it published automatically from GitHub, anyone who can push to `main` could change it to give away the key.
7. **Tell the app where it is.** In the Cloudflare Pages project, add the build variable `VITE_BANDMATE_SERVER` with the server's address, and deploy the site again. For the copy on your computer, put the same line in `app/.env.local`. This address is public and isn't a secret. **Never put a key there.**

To turn it off again, remove `VITE_BANDMATE_SERVER` and deploy the site: the app is back to how it was.

| Later | How |
|---|---|
| Add or remove someone | `npx wrangler secret put ALLOWED_GITHUB_IDS` again, with the whole new list. Someone removed is out at once |
| Change how much AI each person gets | `AI_PER_MINUTE` and `AI_PER_DAY` in `wrangler.jsonc`, then deploy. They start at 20 and 300 |
| Open the app at another address | Add it to `ALLOWED_ORIGINS` in `wrangler.jsonc`, then deploy. Preview addresses aren't on it |

**Cost:** $0 expected on Cloudflare's [free plan](https://developers.cloudflare.com/workers/platform/pricing/) (100,000 requests a day and 5 GB in all), plus the AI usage.

## How saving works

The rules are in `app/src/core/sync`, and the reasons in the [accounts plan](../docs/plans/accounts-plan.md).

- The computer you are on comes first. Changes are stored there, and sent a few seconds later if there is a connection.
- Nothing is sent or changed while you play or record. It catches up when you stop.
- A sign set, section or kept part changed on two computers is kept twice, the second one as "Main 2". Settings merge one by one.
- Only something you delete in the app is deleted from the account. Clearing the browser's data isn't deleting.
- MIDI ports, "Mute browser sound", the microphone answer and where speech is recognized stay with each computer.

## What it does about safety

- It asks GitHub only who you are, with no access to repos, and drops GitHub's token right away.
- People are matched by account number, because a GitHub name can change hands. The list is checked on every request.
- Session tokens and sign-in codes are stored only as hashes. A session ends 90 days after it was last used.
- It passes on only Kazoo's two models, text and the app's own functions. It sets the length of the answer itself, and refuses requests over 120 KB.
- It logs nothing, and never passes on OpenRouter's own error text, which can quote a request.

## Folder

| | |
|---|---|
| `src/index.ts` | The addresses it answers, and who may ask |
| `src/signIn.ts` | GitHub sign-in |
| `src/kazoo.ts` | What may be asked of the AI |
| `src/account.ts` | One small database per person: sessions, AI use, saved items |
| `dev/` | The stand-ins, and running it locally |
| `test/`, `e2e/` | `npm test` runs the real server against the stand-ins. `npm run e2e` runs it with the app in a browser |

## Not checked

- Real GitHub, real OpenRouter and Cloudflare itself. Everything ran locally with stand-ins.
- That a request you cancel is also cancelled at OpenRouter. Cloudflare documents it, but it can't be seen locally. At worst, a cancelled request still costs what its answer would have.
- What saving very large sign sets costs in processing time on the free plan.
