# Hosting and deployment plan

Dec 21, 2026 · @Bryan Guner

## Short version

- **The heavy work should stay on the drummer’s machine, at every stage.** Camera, hand tracking, gesture classification, timing and sound all need to happen within tens of milliseconds of a hand sign. A round trip to a server adds 30 to 150 ms and a failure point on stage. So “hosting” here mostly means *shipping the app to the device*, not running it in the cloud.
- **Stage 1 (now): a static site on Cloudflare Pages.** Free, HTTPS (required for the camera and Web MIDI), a preview URL per branch, unlimited bandwidth on the free plan. Make it an installable PWA so it works offline at a gig.
- **Stage 2 (accounts, saved gestures, shared presets): add a small backend-as-a-service** such as Supabase or Firebase for login and sync. The app still runs locally and works without it.
- **Stage 3 (AI-directed mode): a thin serverless proxy** (Cloudflare Workers) that holds the LLM API key and makes slow, bar-level decisions. Never in the per-frame path.
- **Stage 4 (planned future work, after the first version works): ship an installable desktop app with Tauri** (Electron as fallback) from the same React codebase as the website. It adds stage reliability (fully offline, no tab to close by accident, steadier MIDI, full screen, remembered camera permission), removes browser limits on MIDI, lets a Python or native audio engine sit beside it, and gives a one-click install.
- **Don’t** move hand tracking to a GPU server, and don’t run Logic or audio in the cloud.

## What actually runs where

| Piece | Where it should run | Why |
| --- | --- | --- |
| Camera + MediaPipe hand tracking | On the device (browser, WASM/WebGPU) | Latency, privacy, works offline |
| Teach-a-sign classifier (k-NN / tiny net) | On the device | Trains instantly on a few dozen samples |
| Intent → MIDI engine, clock sync | On the device | Must land on the beat |
| Sound (Logic Pro) | Drummer’s Mac | Already decided in logic-integration.md |
| The app’s files (HTML/JS/model weights) | Static host + CDN | Just downloads, then cached |
| User accounts, saved gesture sets, presets | Hosted backend (later) | Only needed once there’s more than one user or device |
| AI-directed mode (LLM picks next section, chord progression) | Serverless function calling an LLM API (later) | Keeps the API key secret; decisions are per bar, not per frame |
| Crash/error reports, usage stats | Hosted service (later) | Helps debug gig failures |

## Stage 1: ship the MVP as a static web app

**Recommended host: Cloudflare Pages.** Connect the GitHub repo, every push to main deploys, every branch gets its own preview URL (handy to send the drummer a link to test a change). The free plan has unlimited bandwidth, which matters because MediaPipe model files are several MB each.

Alternatives that are also fine: **Netlify** (moved to credit-based pricing, still a free tier), **Vercel** (Hobby plan is non-commercial only, so would need Pro if this is ever sold), **GitHub Pages** (free, but no preview deploys and no serverless functions later).

Things to get right:

- **HTTPS is required.** `getUserMedia` (camera) and Web MIDI only work in a secure context. All the hosts above give it by default. On the local network, `localhost` counts as secure; another machine’s IP does not.
- **Browser support.** Web MIDI works in **Chrome and Edge**. Firefox gates it behind a site-permission add-on prompt. **Safari (and every browser on iPhone/iPad) has no Web MIDI.** So the Logic path needs Chrome or Edge on the Mac (not Safari); the Tone.js fallback engine covers everything else.
- **Bundle the model files** (`hand_landmarker.task`, WASM) with the app instead of loading them from Google’s CDN, so the app works offline and isn’t hit by upstream changes.
- **Make it a PWA** (a service worker that caches the app and models). The drummer installs it once from Chrome; at a gig with no Wi-Fi it still opens. *Built on `gig-ready`.*
- **Version pinning for gigs.** Keep production on a tagged release; test new features on preview URLs. A bad deploy right before a show is the main real-world risk here. *On `gig-ready` each computer pins its own version: a new one is downloaded, then waits until “New version: update” is pressed, which is only offered before Start.*
- **Gesture data stays local** in IndexedDB at first. Add export/import of a gesture set as a JSON file so it can be backed up or moved between machines with no backend.

Cost: $0. A custom domain is \~$10 to $15 a year if wanted.

### Deployment settings (Cloudflare Pages)

Live at **https://gesture-bandmate.pages.dev** since Dec 21, 2026. The Pages project `gesture-bandmate` is connected to the GitHub repo `bgoonz/Gesture-Recognition-Bandmate`. A push to `main` rebuilds and publishes the site; other branches get preview URLs. For now production follows `main` rather than tagged releases.

| Setting | Value |
| --- | --- |
| Production branch | `main` |
| Framework preset | None |
| Root directory | `app` |
| Build command | `npm run build` |
| Build output directory | `dist` |
| Environment variables | none |

- **Node version** comes from `app/.node-version`.
- **Hand-tracking and piano files** are not in git. `npm run build` first runs `app/scripts/fetch-assets.mjs`, which puts them in the build. On a build server (`CI=true`, which Pages sets) a failed download fails the build, so the previous good site stays online; retry the deployment from the dashboard.
- **Limits:** Pages refuses any file over 25 MiB. The largest today is the MediaPipe wasm at about 13 MiB.
- **Page addresses:** Pages serves `index.html` for unknown paths as long as there is no `404.html`, so don't add one.
- **Per-browser data:** signs, settings and the OpenRouter key are saved per web address, so the live site starts empty. Move signs across with "Save to file" and "Load file" on the Train screen.

## Stage 2: accounts, sync and sharing

> Built since, without Supabase and without sharing, but not turned on: see the [accounts plan](accounts-plan.md).

Trigger: when you want the same trained signs on two machines, multiple users, or a library of shared presets / Logic templates.

**Recommended: Supabase** (Postgres + auth + file storage, generous free tier, open source so it can be self-hosted later). **Firebase** is the equivalent on Google’s side and is also fine; pick whichever you already know.

What goes in it:

- Users and login (email magic link or Google).
- Gesture sets: the landmark samples + labels + the sign → intent mapping. These are small (KB per sign).
- Presets: key, progressions, scene maps, macro maps.
- Optional: shared/community gesture packs.

Design rule: **local-first.** The app reads and writes IndexedDB, and syncs to the backend in the background. A gig must never depend on the network.

Cost: free tier to start; Supabase Pro is about $25/month when needed.

## Stage 3: AI-directed mode

The LLM (Claude via the Anthropic API, or another) should act like a bandleader making decisions every bar or phrase: “move to the bridge”, “suggest the next chord”, “raise intensity”. It must not sit between a hand sign and the sound.

- **A Cloudflare Worker** (or Supabase Edge Function / Vercel Function) receives a compact state summary (key, current section, tempo, recent gestures) and returns the next intent. The API key lives only in the Worker.
- The app **asks ahead of time** (e.g. one bar early) and applies the answer on the next bar boundary, so model latency (hundreds of ms to seconds) is hidden by the music.
- Add per-user rate limits and a monthly spend cap in the Worker.
- Keep a deterministic fallback: if the call fails or is late, the app keeps playing what it was playing.

Cost: Workers free tier covers 100k requests/day; LLM usage is the real cost and depends on how often it’s called (once per bar at 120 bpm is 30 calls/minute, so prefer once per phrase or on demand).

## Stage 4: an installable desktop app

**Built, Dec 29, 2026, not yet tried on a Mac or Windows:** see [the installed app](../architecture/desktop-app.md).

**Decided (Bryan, Dec 21): this is planned future work.** Build the website first; once the first version works, ship an installable desktop app alongside it. Both share one React codebase, and the heavy work (hand tracking, sound) runs on the drummer's machine either way. **Tauri is preferred over Electron** because it is much lighter on memory and CPU, which matters while video and audio are running.

What the installed app adds, mainly stage reliability:

- Works fully offline, with no browser tab to close by accident.
- Steadier MIDI to Logic (native MIDI instead of browser Web MIDI).
- Launches full screen and remembers camera permission.

Other signs it would be needed sooner: you need Safari/Mac support without Web MIDI, a Python or native audio engine, direct access to IAC / MIDI settings, auto-launching Logic, or a proper installer for non-technical users.

- **Tauri 2** wraps the same web front end in a small native app (Rust backend, uses WebView2 on Windows). There’s a community `tauri-plugin-midi` that polyfills Web MIDI through native MIDI, which also fixes macOS where the system webview has no Web MIDI. Small installers (a few MB) and built-in auto-updates.
- **Electron** is the heavier but most predictable option: it bundles Chromium, so camera, WebGPU and Web MIDI behave exactly as in Chrome. Larger downloads (\~100 MB+).
- Either way, the web build on Cloudflare Pages keeps working as the zero-install demo.
- Distribute through **GitHub Releases** with the built-in updater. Code-signing certificates (Windows \~$100 to $300/year, Apple Developer $99/year) avoid scary install warnings once real users are involved.

If a Python engine comes back (MediaPipe Python + mido), package it as a sidecar binary (PyInstaller) launched by the Tauri/Electron app, talking to the UI over localhost WebSocket.

## Things to avoid

- **Cloud GPU hand tracking** (sending video to a server): adds latency and bandwidth, costs money, and raises privacy concerns, with no accuracy gain over on-device MediaPipe.
- **Cloud audio rendering / streaming sound back**: latency makes it unplayable with a live drummer.
- **Kubernetes, containers, a custom API server** before there’s a reason. The app has no server-side load until Stage 2, and even then a managed backend is enough.

## CI/CD and operations checklist

- GitHub Actions: lint + unit tests (the MIDI engine is plain JS and testable in Node) on every PR; Cloudflare Pages builds previews automatically.
- Tag releases (`v0.3.0`) and deploy production only from tags. Keep the previous release one click away for rollback.
- Error reporting with **Sentry** (free tier) so failures at a rehearsal can be diagnosed later.
- A “gig mode” checklist in the app: camera OK, MIDI port `Bandmate` found, clock received, model loaded, offline cache ready.

## Rough cost by stage

| Stage | Monthly cost |
| --- | --- |
| 1. Static PWA | $0 (domain optional) |
| 2. + accounts/sync | $0, then \~$25 at scale |
| 3. + AI mode | Workers free; LLM usage varies |
| 4. + desktop app | $0 hosting; code signing \~$10 to $40/month equivalent |

## Open questions

1. Is this staying a tool for one drummer, or might other people use it (or pay for it)? That decides when Stage 2 and code signing matter, and rules out Vercel Hobby for commercial use.
2. Will the drummer ever use a Mac or iPad? If so, the desktop app (Stage 4) moves earlier, because Safari has no Web MIDI.
3. Is there a domain name you’d like to use?

## Sources

- [Can I use: Web MIDI](https://caniuse.com/midi), [MDN Web MIDI API](https://developer.mozilla.org/docs/Web/API/Web_MIDI_API), [Firefox add-on-gated Web MIDI](https://groups.google.com/a/mozilla.org/g/dev-platform/c/15O04X2jE28), [WebKit bug 107250](https://webkit.org/b/107250)
- [Cloudflare Pages vs Vercel vs Netlify, pricing and limits (2026)](https://hostfleet.pages.dev/cf-pages-vs-vercel-vs-netlify-2026/), [Cloudflare Pages pricing and bandwidth 2026](https://www.devtoolreviews.com/reviews/cloudflare-pages-pricing-bandwidth-limits-2026)
- [tauri-plugin-midi](https://docs.rs/crate/tauri-plugin-midi/0.2.0/source/README.md)
