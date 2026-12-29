# Hosting Bandmate and Music Lab together

Dec 23, 2026. Research and a plan only: nothing has been moved or changed in either repo.

## Recommendation

1. **Host them together by address, not by repo.** When you want them to feel like one family, give Bandmate the address `bandmate.practicelabmusic.com` and link the two sites. That is a Cloudflare setting and two links. Both keep their own repo, releases and licence.
2. **Keep two repos for now.** They share no code today, and joining them would slow both down (see "What joining would cost").
3. **If they do join later, move Bandmate into Music Lab as `apps/bandmate`.** Don't create a new monorepo: Music Lab already is one.
4. **Skip Turborepo and micro front ends.** Neither solves a problem these apps have.

## What Music Lab is today

Reviewed: [bgoonz/MusicLab](https://github.com/bgoonz/MusicLab), `main` at `fd8e2e0` (Dec 21). This was a quick read of its structure, rules, deployment and shared packages; nothing was installed or run. The copy in `C:\MY-WEB-DEV\MusicLab` is an old one from Nov 30, on the `rewrite` branch, so don't plan from it. Music Lab's own rules say the working copy is on the Mac.

The product is called Practice Lab and is live at practicelabmusic.com. It is already a pnpm workspace with separate deployments:

| Part | What it is | Where it runs |
| --- | --- | --- |
| `apps/web` | The React site | Firebase Hosting |
| `apps/sandbox` | The isolated page that runs practice tools | Cloudflare Pages, uploaded by script |
| `apps/worker` | Hosted AI, credits and Stripe payments | Cloudflare Workers |
| `apps/mobile` | iPhone and Android apps around the site | App stores |
| `services/` | Stem separation and note transcription | Modal |
| `packages/` | `sdk` (sound, theory, timing), `protocol`, `generator` | Used by the apps |

It also has its own merge train (`npm run land`), which merges, tests and deploys finished branches from the Mac.

## How the two compare

| | Bandmate | Music Lab |
| --- | --- | --- |
| Going live | Push to `main`; Cloudflare builds it | `npm run land` on the Mac; GitHub pushes are occasional |
| Where work happens | Windows laptop | Mac |
| Packages | npm | pnpm |
| Node | 22 | 26 |
| TypeScript, Vite | 5.8, 6 | 7, 8 |
| React, Tone.js | 19, 15.1.22 | 19, 15.1.22 |
| Licence | AGPL, on the `strudel` branch, not yet on `main` | None stated; its docs call it a "closed paid web app" |
| Local address | `127.0.0.1:5174` | Tool sandbox also uses `127.0.0.1:5174` |

The last row matters already: the two can't run at the same time on one computer.

## Is there code worth sharing?

There is overlap in subject, but nothing is ready to share as is.

| Area | Verdict |
| --- | --- |
| Recorded drums, bass, piano and grooves (about 26 MB in Music Lab) | **Best candidate.** Could make Bandmate's browser sound better. Check each sample set's licence first. |
| Chord names, Roman numerals, progressions, voicings | Possible later. Music Lab's is much larger; Bandmate's is small and works. |
| Clock and scheduling | **Keep separate.** Bandmate times MIDI messages to Logic; Music Lab times browser audio. |
| Hand tracking and signs | Only Bandmate has it. |
| Accounts and the AI service | Possible later, if Bandmate needs sign-in or a hosted AI key. It can call these over the network without sharing a repo. |

So "wait until there is code to share" holds up, with a clear first candidate: the recorded band sounds.

## What joining would cost

- **Slower Music Lab releases.** Its release check runs the full browser suite when a changed file isn't covered by a browser test it knows, or when the shared package list changes. I ran its file-matching step on sample Bandmate paths, and it recognised none of them. Until that script is taught to skip Bandmate, almost every Bandmate code change would trigger the full suite.
- **Slower Bandmate releases.** Bandmate goes live on a push to `main`. Music Lab only lets its landing script change `main`, and that script is set up for the Mac. One of the two habits would have to give.
- **A tool upgrade first.** Bandmate would move to pnpm, and to newer Node, TypeScript and Vite.
- **A new Cloudflare project, probably.** Cloudflare's docs describe no way to point an existing Pages project at another repo. A new project may mean a new `pages.dev` address.

## The licence line

Kazoo's Strudel packages are AGPL, so Bandmate as a whole has to be. This is my reading, not legal advice:

- **Two separate apps in one repo is fine.** The AGPL says that sitting beside a covered program doesn't put the other programs under it.
- **Music Lab must not include Bandmate code that contains Strudel.** That could require Music Lab, including the paid parts, to be AGPL too. This is the strongest reason not to load Bandmate inside Music Lab's page as a micro front end.
- **Music Lab code can go into Bandmate** if you wrote it and are happy to release that piece under the AGPL. Third-party code and samples need their own check.

If the repos ever join, each app needs its own `LICENSE` file, and an automated check should stop anything in Music Lab importing from Bandmate.

## Why not Turborepo or micro front ends

- **Turborepo** speeds up builds and tests by skipping work that hasn't changed. It doesn't deploy anything. Music Lab already has separate deployments and its own way of choosing which tests to run, so Turborepo would be a second system for the same job.
- **Micro front ends** make several apps look like one site by routing paths to different apps. Turborepo's version is for local development only; you would build the live routing yourself. Music Lab's site also blocks the camera on nearly every page, which Bandmate needs. And on stage, the drummer's app shouldn't depend on another site being up.

## The plan

### Stage 1: one family of sites (when you want it)

A Cloudflare dashboard change for you, plus one small code change in each repo.

1. In Cloudflare, open the `gesture-bandmate` project, then **Custom domains**, and add `bandmate.practicelabmusic.com`. If Cloudflare manages the domain, which Music Lab's `www` redirect suggests, it adds the DNS record itself.
2. Check camera, microphone, MIDI and Kazoo at the new address, in Chrome.
3. Add a link to Bandmate in Music Lab, and a small link back on Bandmate's setup screen. Nothing goes on the performance screen.
4. Keep `gesture-bandmate.pages.dev` working.

**Watch out:** trained signs, settings and the OpenRouter key are saved per address. The drummer would start empty at the new one, and must move signs with "Save to file" and "Load file". So do this before anyone trains a full set on the live site, and never right before a gig.

**To undo:** remove the custom domain. The old address is unaffected.

### Stage 2: share one thing without joining (when Bandmate needs it)

**Built on the `recorded-sounds` branch, Dec 29, 2026.** What was chosen:

| Part | Recording | From Music Lab? |
| --- | --- | --- |
| Drum kit | MuldjordKit, three loudnesses (CC BY 4.0) | Yes |
| Bass, for bass lines and under chords | Fashionbass, two loudnesses and two takes (CC0) | Yes |
| Riffs | 1977 Rhodes electric piano, two loudnesses (CC BY 4.0) | Yes |
| Congas, shaker, claps, tambourine, cowbell, cabasa | Versilian Community Sample Library (CC0) | No: Music Lab has no congas, and its others come from a small General MIDI sound font |
| Chords | The recorded grand piano Bandmate already had | No change |

- **To compare:** Settings, "Recorded instruments". It switches while music plays, and "Kazoo, recorded instruments off" does the same.
- **Not copied:** Music Lab's recorded grooves and strumming, which are playing styles rather than sounds.
- **Pad and drone stay synth sounds.** Bass notes under a held chord start as a recording, then a soft synth note swells in, because a real bass string dies away after about three seconds.
- The files are 3 MB in all, with their licences in `app/public/sounds/band/LICENSES.md`.

Start with the recorded band sounds. Copy the chosen files into Bandmate with their licence notes. Bandmate must keep its own copy so it works offline at a gig. If the same code then needs fixing in both places more than once or twice, that is the sign to consider Stage 3.

### Stage 3: join the repos (only if a trigger is met)

Join when at least one of these is true:

- The same code is being changed in both repos every month.
- One feature regularly needs matching changes in both apps.
- Bandmate needs Music Lab's accounts or payments closely enough that they must be released together.

Steps, each on a branch, with both live sites untouched until step 6:

1. Finish or park all open Bandmate branches. Moving with several in progress makes every one of them painful to merge.
2. In Bandmate's own repo, move to pnpm and Music Lab's Node, TypeScript and Vite versions. Release it and confirm nothing broke.
3. Bring Bandmate into Music Lab as `apps/bandmate`, keeping its history, with its docs under `docs/bandmate`. Add its `LICENSE`, and give it a new local port.
4. Teach Music Lab's scripts about it: skip Music Lab's browser suite for Bandmate-only changes, run Bandmate's own tests instead, and add Bandmate as something that can be deployed. Add the import check from the licence section.
5. Make the landing script work from the Windows laptop, or decide that Bandmate releases happen on the Mac.
6. Create the new Cloudflare Pages project, set to rebuild only when `apps/bandmate` or a package it uses changes. Test it at its preview address, then move `bandmate.practicelabmusic.com` to it. Because the address stays the same, saved signs survive. This is why Stage 1 comes first.
7. Keep the old repo and project for a month as the way back, then archive the repo.

## What I couldn't confirm

- Whether Cloudflare manages the DNS for practicelabmusic.com. The repo suggests it; the dashboard will show it.
- Whether newer Music Lab work is on the Mac and not yet on GitHub.
- How long Music Lab's full browser suite takes today. Its notes mention a 37-minute run.

## Sources

- Music Lab: [working rules](https://github.com/bgoonz/MusicLab/blob/main/docs/rules.md), [repository map](https://github.com/bgoonz/MusicLab/blob/main/docs/code-architecture/02-repository-map.md), [release test selection](https://github.com/bgoonz/MusicLab/blob/main/scripts/release-select.mjs), [site headers](https://github.com/bgoonz/MusicLab/blob/main/firebase.json), [its AGPL notes](https://github.com/bgoonz/MusicLab/blob/main/docs/plans/song-chord-map-robust.md)
- Cloudflare Pages: [monorepos](https://developers.cloudflare.com/pages/configuration/monorepos/), [custom domains](https://developers.cloudflare.com/pages/configuration/custom-domains/), [Git integration](https://developers.cloudflare.com/pages/configuration/git-integration/)
- Turborepo: [micro front ends](https://turborepo.dev/docs/guides/microfrontends), [adding it to an existing repo](https://turborepo.dev/docs/getting-started/add-to-existing-repository)
- Licence: [AGPL text, section 5](https://github.com/spdx/license-list-data/blob/main/text/AGPL-3.0-or-later.txt), [@strudel/core on npm](https://registry.npmjs.org/@strudel/core/1.3.0)
- Bandmate: [hosting plan](hosting-plan.md)
