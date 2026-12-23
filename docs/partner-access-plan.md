# Partner access plan

Written December 23, 2026. Research and a plan only: nothing is built, no account was created and nobody was given access.

**Question:** how can Bryan's partner pull this repo, sign in, and have Kazoo's AI and the jam partner work, using Bryan's OpenRouter and Modal accounts, without the keys getting out?

This plan assumes one partner. The design works for a few people; opening it to the public would need a different one.

## Recommendation

1. **Build a small server that holds the keys.** The partner signs in with GitHub. The server checks that they are on Bryan's list, then makes the OpenRouter and Modal calls for them. They never receive a key.
2. **Do OpenRouter first, Modal second.** Kazoo works today. The live jam partner is still being tested, so connect it once it has passed.
3. **If the partner needs Kazoo sooner, give them their own capped OpenRouter key.** This needs no code: Settings already has a box for it. Delete that key when the server is ready.
4. **Don't invite the partner to the current Modal workspace.** It would give them access to Practice Lab by default (see below).
5. **Don't send anyone Bryan's own keys.** They can't be limited to one person, and replacing them would break everything that uses them.

## Where things stand

| | Today | On the partner's computer |
| --- | --- | --- |
| The app: signs, chords, rhythms, MIDI | Runs in the browser, no account | Works after `npm ci` and `npm run dev` |
| Kazoo's simple commands | Handled in the app, no key | Works |
| Kazoo's free-form requests | The browser calls OpenRouter with a key typed into Settings | Needs a key |
| Live jam partner (test page, `jam-partner` branch) | A program on Bryan's PC rents a GPU using the Modal login saved there | Doesn't work without a Modal login |

**What is public now:** the GitHub repo and the live site, https://gesture-bandmate.pages.dev. Anyone can read all the code.

- No OpenRouter or Modal key was found in the git history or in the built app on the PC. The search looked for the usual key formats, so it is a good sign, not proof.
- `secrets.md` and `.env` are git-ignored and have never been committed.
- The live site has no key of its own. A visitor has to type in theirs.

**A container doesn't solve this.** Whoever runs a container can read any key inside it. The web app needs only Node, and the camera and MIDI run in the browser anyway. So "out of the box" should mean a normal install plus a sign-in button.

## The options compared

| | A. Small server with sign-in | B. Capped key plus Modal invite | C. Capped key plus a separate Modal workspace |
| --- | --- | --- | --- |
| Partner's setup | Click "Sign in with GitHub" | Paste a key; join Modal; install Python and Modal; log in | Same as B |
| Do they hold a key? | No | Yes, their own | Yes, their own |
| Can they reach Practice Lab's Modal services? | No | **Yes, unless locked down first** | No |
| Limit on AI spending | OpenRouter, per key | OpenRouter, per key | OpenRouter, per key |
| Limit on GPU spending | The server's minutes limit, then Modal's workspace budget | Only the budget shared with Practice Lab | The new workspace's own budget |
| Removing access | Take them off the list | Delete the key and remove them from Modal | Same as B |
| Work to build | Server, sign-in, app changes | None for Kazoo | None for Kazoo |
| Running cost | $0 expected, plus usage | $0, plus usage | $0, plus usage |

A is the only one that matches "sign in and it just works". B and C suit a partner who will develop the Modal code themselves. If that happens, use C.

## Would a Modal invite expose Practice Lab?

**Yes, by default.**

- Modal gives a new member full read and write access to every regular environment ([roles guide](https://modal.com/docs/guide/rbac)).
- Practice Lab's instructions deploy its two services, song separation and note transcription, without naming an environment. That means they go to the workspace's default one. A member could change them, or run code there that reads their secret.

It can be reduced, not fully removed:

- **Practice Lab's environment can be locked** with a default of "No Access". Modal offers this on every plan. It would be a change to Practice Lab, so it needs its own decision and test.
- **Spending would still be shared.** Members can create their own environments ([workspace roles](https://modal.com/docs/guide/workspace-roles)), so Bandmate's one-GPU limit wouldn't hold them. A spending cap for a single environment needs Modal's Team plan, $250 a month ([budgets](https://modal.com/docs/guide/budgets), [pricing](https://modal.com/pricing)).
- **One budget covers both projects.** If it runs out, Practice Lab's services can stop too.

That last point is true today, partner or not. Before the partner uses the GPU, I recommend moving Bandmate to **its own Modal workspace**, with its own hard cap. Modal lets you [create more than one](https://modal.com/docs/guide/workspaces). I couldn't confirm whether a second workspace gets its own $30 of free monthly credit.

I read Practice Lab's code on GitHub. I didn't open the Modal dashboard, so check there which environment it really uses.

## How the server would work

```
partner's browser                 Bryan's server                    outside services
(local copy or live site)         (Cloudflare Worker)

 "Sign in with GitHub"  ------->  on the list?  ---- no --> refused
                                      | yes
 Kazoo request          ------->  allowed model, size, rate  ---->  OpenRouter (capped key)
 Jam start, live audio  ------->  minutes left, nobody else on -->  Modal (one GPU)
```

**Where:** a Cloudflare Worker, in a new `server/` folder beside `app/`. Bandmate already uses Cloudflare. The free plan allows [100,000 requests a day](https://developers.cloudflare.com/workers/platform/pricing/), and time spent waiting for the AI [doesn't count](https://developers.cloudflare.com/workers/platform/limits/) against its processing limit.

**Which sign-in:**

| Method | For | Against |
| --- | --- | --- |
| **GitHub (recommended)** | The partner probably has an account already. No password for us to store. It needs no access to their repos. Works on the local copy and the live site | We write and test the sign-in code. The partner needs a GitHub account |
| Cloudflare Access (code by email) | Less code; the list is kept in a dashboard. Free up to 50 people | Setup [asks for a payment card](https://developers.cloudflare.com/learning-paths/zero-trust-web-access/initial-setup/create-zero-trust-org/). Awkward when the app and server have [different addresses](https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/authorization-cookie/cors/), as here |
| A shared password | Simplest | Can be passed on, and doesn't say who is using it |

**After sign-in,** the app keeps a pass that only works with this server. The server checks the list on every request, so removing someone takes effect at once. The pass lasts 30 days and renews with use.

**On stage nothing changes.** Sign-in belongs to setup. If the pass or the internet fails mid-song, signs, chords, rhythms and Kazoo's simple commands carry on, and no sign-in prompt appears over the performance screen.

### Rules the server must enforce

1. Only listed GitHub accounts, matched by GitHub's permanent account number, because usernames can change hands.
2. Only the requests Bandmate makes: the chosen models, a maximum length and a maximum rate. The app has limits today, but they run in the browser, where they can be bypassed.
3. Only calls from the live site and the local app address.
4. One jam at a time, with a monthly allowance of minutes.
5. No keys, request text or audio in its logs.
6. An off switch for each service that doesn't need a code change.

### Two easy ways to leak the keys

- **Putting a key in the website's build settings.** Anything the web app can read is public. Keys go only in the Worker's secret store. Bryan types them into a hidden prompt, never into chat or a file in the repo.
- **Publishing the server automatically from GitHub.** Anyone who can push to `main` could then change the server to reveal the keys. The website can keep publishing on push. The server should be published by Bryan, after looking at the change.

## Spending limits

Suggested starting amounts, for Bryan to change:

| | Limit | What it buys |
| --- | --- | --- |
| Kazoo's AI | $5 a month, on a key used only by this server | A gig with 200 AI requests costs 4 cents to $1.25, per the [voice plan](voice-control-architecture.md), so at least four gigs |
| Jam partner | $10 a month | About 17 full sessions. By the test page's own price table, its GPU setup costs about 4.4 cents a minute, or up to 58 cents for a 10-minute session with 3 minutes of startup |

Each has two layers. The server refuses first; the provider's own cap is behind it.

- **OpenRouter** rejects a key's requests once it reaches its cap, which can [reset monthly](https://openrouter.ai/docs/guides/best-practices/capping-shared-agent-keys). A cap can also be limited to [chosen models](https://openrouter.ai/docs/guides/features/guardrails).
- **Modal** stops paid work at the workspace budget. The existing one-GPU limit and automatic shut-off stay.

Bryan is responsible for everything done through these accounts. [OpenRouter's terms](https://openrouter.ai/terms) hold the account owner liable for all use of its keys and forbid reselling access. Letting a partner use the app is not reselling as I read it, but charging people for access would need a proper check.

## The plan

### Step 0: Kazoo for the partner now (optional, no code)

1. In OpenRouter, Bryan creates a key named for the partner, with a $5 monthly limit and an expiry date about a month away.
2. Bryan passes it on through a password manager's sharing feature, not email or chat.
3. The partner pastes it into Settings, "OpenRouter API key".

If it leaks, the most it can cost is what is left of that month's $5, and deleting it ends it.

### Step 1: sign-in and Kazoo

1. Wait for the open branches that change Kazoo and Settings (`strudel`, `simple-settings`, `usability-fixes`) to merge.
2. Build `server/` with sign-in, the list and the OpenRouter route. Test it with a fake GitHub and a fake OpenRouter, so testing costs nothing.
3. In the app, add "Sign in with GitHub" to Settings. Keep the key box as the alternative for everyone else.
4. **Bryan does:** register the GitHub sign-in (free), create the server's capped OpenRouter key, enter both as Worker secrets, add the partner to the list, publish the server.
5. Write a one-page partner setup guide and follow it on a clean computer.

**Done when:** the partner goes from a fresh clone to a working free-form Kazoo request by following that page; someone not on the list is refused; removing the partner blocks their next request; and a search of the built site finds no key.

### Step 2: the jam partner

Start only when the live test has shown the jam partner is worth keeping.

1. **Bryan decides** whether to create the separate Modal workspace, and sets its budget.
2. Change the jam service from "started by Bryan's PC for each session" to one that is always available but costs nothing while idle. Modal should require its own password on it, so strangers are [turned away before a GPU starts](https://modal.com/docs/examples/basic_web).
3. Pass the live audio through the server, which adds that password. The partner then needs no Python and no Modal account.
4. Add the minutes allowance, the one-at-a-time rule and the off switch.

**Test this before building the rest of step 2:** whether live audio passes through the server and Modal's password check, and how much delay it adds. I found no page that confirms the combination. If it fails or feels late, the fallback is a one-time ticket from the server that lets the browser connect to Modal directly.

**Done when:** a stranger's request starts no GPU, a second jam is refused while one is running, and a session stops by itself when the page closes.

## What Bryan needs to decide

1. **Build the server (option A)?** Recommended.
2. **Is it one partner, or more people later?** The plan assumes one.
3. **Does the partner have a GitHub account?** If not, use the email code instead.
4. **Are $5 and $10 a month the right caps?**
5. **A separate Modal workspace for Bandmate?** Recommended, but not needed until step 2.

## What I couldn't confirm

- Which Modal environment Practice Lab really uses, and whether it is already locked.
- Whether a second Modal workspace gets its own free credit.
- That live audio works through both the server and Modal's password check.
- What kind of computer the partner has. The jam partner's sound and the setup guide should be tried on it.
