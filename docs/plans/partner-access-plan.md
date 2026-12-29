# Partner access plan

Written December 23, 2026, and shortened the same day after the live backing band was cut from Bandmate. Research and a plan only: nothing is built and nobody has been given access.

**Question:** how can Bryan's partner pull this repo and have everything work, using Bryan's OpenRouter account, without the key getting out?

## Recommendation

**Give the partner their own OpenRouter key with a $5 monthly cap. Don't build a sign-in server yet.**

With the live band gone, OpenRouter is the only paid service the app uses. A capped key covers it today, with no code to write or look after. A server would replace one paste into Settings with one sign-in click.

What this gives up: the partner holds a key, and doesn't sign in. If that key leaks, the most it can cost is what is left of that month's $5, and deleting it ends it. Bryan's own key is never shared.

**Build the server when one of these is true:**

- More than two or three people need access.
- People Bryan doesn't know should be able to use Kazoo's AI on Bryan's account.
- The app starts using a paid service that can't give each person a capped key.
- Accounts are being added anyway, for example to sync signs between computers.

## What works without any key

| | On the partner's computer |
| --- | --- |
| Signs, chords, rhythms, MIDI | Works after a normal install |
| Kazoo's simple commands ("stop", "louder", "tempo 100") | Works |
| Kazoo's free-form requests | Needs an OpenRouter key |

If the key is missing, runs out or can't be reached mid-song, only the free-form requests stop.

## Setting it up

**Bryan, in OpenRouter:**

1. Create a new key named for the partner. Don't reuse an existing one.
2. Set its limit to $5, [resetting monthly](https://openrouter.ai/docs/guides/best-practices/capping-shared-agent-keys).
3. Give it an [expiry date](https://openrouter.ai/docs/guides/overview/auth/management-api-keys), such as three months away. An expiry can't be changed later; when it passes, make a new key.
4. Optional: allow only [the models Kazoo uses](https://openrouter.ai/docs/guides/features/guardrails).
5. Share it through a password manager's sharing feature. Don't use email or chat, and never put it in the repo.

**The partner, once:**

1. Install Git and Node 22, then run this in a terminal:

   ```bash
   git clone https://github.com/bgoonz/Gesture-Recognition-Bandmate.git
   cd Gesture-Recognition-Bandmate/app
   npm ci
   npm run dev
   ```

2. Open http://127.0.0.1:5174/ in Chrome or Edge.
3. Paste the key into Settings, "OpenRouter API key".

The key stays in that browser. The local copy and the live site store it separately, so it has to be pasted once in each.

**To remove access:** delete the key in OpenRouter.

**Is $5 enough?** A gig with 200 AI requests costs 4 cents to $1.25, per the [voice plan](../architecture/voice-control-architecture.md), so it covers at least four gigs a month. Raise it if testing uses more.

## Keeping keys safe

- The repo and the live site are public. No OpenRouter key was found in the git history or in the built app on Bryan's PC. That search looked for the usual key format, so it is a good sign, not proof.
- `secrets.md` and `.env` are git-ignored and have never been committed.
- **Never put a key in the website's build settings.** Anything the web app can read is public.
- **A container wouldn't hide a key.** Whoever runs it can read what is inside. The app needs only Node, so a container adds nothing here.
- [OpenRouter's terms](https://openrouter.ai/terms) make the account owner responsible for everything done with its keys, and forbid reselling access.

## If the server is needed later

> Built since, but not turned on: see the [accounts plan](accounts-plan.md) and [server/README.md](../../server/README.md).

A small Cloudflare Worker, in a `server/` folder beside `app/`, would hold the key. The partner signs in, the server checks a list, and it makes the OpenRouter call for them.

- **Sign-in:** GitHub. It stores no passwords, needs no access to anyone's repos, and works for both the local copy and the live site. An email code through Cloudflare Access is the alternative, but its setup [asks for a payment card](https://developers.cloudflare.com/learning-paths/zero-trust-web-access/initial-setup/create-zero-trust-org/).
- **The server must** match people by GitHub's permanent account number, allow only the models and request sizes Bandmate uses, limit how often each person can ask, and keep request text out of its logs.
- **The provider's cap stays** as the backstop, on a key used only by the server.
- **Publish it by hand.** If it published automatically from GitHub, anyone who can push to `main` could change it to reveal the key.
- **Sign-in stays in setup.** It must never interrupt the performance screen.
- **Cost:** $0 expected on Cloudflare's [free plan](https://developers.cloudflare.com/workers/platform/pricing/), plus AI usage.

## Not checked

- The partner's setup steps on a clean computer.
- What kind of computer the partner has.
