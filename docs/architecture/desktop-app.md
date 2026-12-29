# The installed app

Dec 29, 2026 · stage 4 of the [hosting plan](../plans/hosting-plan.md), section 10 of the
[performance architecture](performance-architecture.md)

Bandmate as an app for Mac and Windows, made with Tauri. It is the same React app as the website
(`app/`), in a window that brings its own MIDI (`desktop/`). How to build and test it is in
[`desktop/README.md`](../../desktop/README.md).

## What has been run, and what hasn't

| | Linux | Mac | Windows |
|---|---|---|---|
| Note timing, silencing | Tested | Tested | Tested |
| The app in its window, with pretend MIDI ports | Tested | Not run | Not run |
| Installer | Built (15 MB), not installed | Built (31 MB), installs, and the app starts (macOS 15, Intel) | Built (14 MB), installs, and the app starts |
| Real MIDI ports | Not run | "Bandmate" and "Bandmate Clock" show up for other apps | Not run |
| Camera, sound, Logic, Kazoo | Not run | Not run | Not run |

The workflow `.github/workflows/desktop.yml` does all of this on GitHub's machines. The installers are
at the bottom of a run's page.

Measured on Linux through the whole chain, from the app's scheduler in the window to the pretend
port: no note missing, and a shaker on every 16th within about 1 ms of its grid in the middle and
7 ms at worst, both on the app's own tempo and following a pretend Logic. The native part alone,
in the test that prints how late notes are:

| | Middle | Worst |
|---|---|---|
| Linux | under 0.01 ms | 0.07 ms |
| Windows | 0.005 ms | 0.6 ms |
| Mac, as an ordinary thread | 2.3 ms | 50 ms |
| Mac, as the kind of thread that plays sound (`midi/src/priority.rs`) | 0.005 ms | 0.14 ms |

## Why Tauri, and not Electron

Nothing found rules Tauri out. The findings the plans marked unverified:

| Question | Answer |
|---|---|
| Camera in a Mac window | Works if the app declares why it wants it. Tauri 2.13 lets the app answer the window's own question, so only the system asks, once per installed version (see signing below). Read in Tauri's source, not tried |
| MIDI in a Mac window | None, so the native side does it |
| Does `tauri-plugin-midi` wait for timestamps? | Version 0.3.1 does, but with an ordinary timer, and it doesn't stop the notes if the page dies. So we have our own |
| Slowed down behind Logic? | Tauri can switch that off from macOS 14 on, which is why the app needs 14. The app also asks macOS not to nap it or dim the screen. Not tried |
| Hand tracking in WebKit, the Mac window's engine | The model loads and looks at a picture in Linux's version of WebKit, on the page and without a graphics card. In the worker it needs WebGL 2 there, which Safari has had since 17. Not tried on a Mac |
| Speech recognition | See below. Electron would be no better: it has none that works |

Electron stays the fallback if hand tracking or the camera turn out badly on the Mac.

## Kazoo

- **Typing to Kazoo works everywhere.**
- **Mac: probably listens.** WebKit passes speech to Apple's own recognition when the app declares
  why ([WebKit bug 239816](https://bugs.webkit.org/show_bug.cgi?id=239816)), and ours does. The sound
  may go to Apple, and the app says so.
- **Windows: don't count on it.** The window has the feature, but it is reported to fail with a
  "network" error since version 153 of Microsoft's WebView2
  ([issue 5724](https://github.com/MicrosoftEdge/WebView2Feedback/issues/5724)). The app then says it
  can't reach the speech service and that typing works.
- **Linux: no.** The app says so.

Speech recognition that runs inside the app (branch `kazoo-hearing`) would work the same in all of them.

## How MIDI works

```
page: scheduler ── messages, up to 150 ms early ──▶ native: queue ── each at its time ──▶ port
page: MidiClock ◀── Logic's clock, stamped on arrival ── native ◀── port
page: "still here" every 0.5 s ──▶ native: watchdog
```

- **The page still decides what to play and when; the native side makes it happen on time.** Section
  10 suggested moving the clock and bar lines into Rust as well. That would mean writing the scheduler
  twice, once for the website. Sending early gives the same steadiness as long as the page is never
  held up for longer than 150 ms.
- **It looks like Web MIDI to the app** (`app/src/services/native/midiAccess.ts`), so everything from
  `services/midi.ts` up is the same code on the website and in the app.
- **It hears several inputs at once**: Logic's clock, a foot switch and a drum kit. Only the ports the app
  listens to are open, because on Windows an open port can't be used by another program.
- **Nothing is left hanging.** The native side knows which notes are sounding. It drops what is queued
  and stops them all when the page crashes, reloads or doesn't answer for 3 seconds, when the window
  closes, when the app crashes or is told to stop. A page that was only frozen then starts its chord
  and drone again. If the system kills the app outright, nobody can send anything: use Logic's own panic.
- **On a Mac there is nothing to set up in Audio MIDI Setup.** If there is no "Bandmate" port, the app
  makes "Bandmate" and "Bandmate Clock" itself, for as long as it runs. IAC buses that already exist
  are used instead. Not tried with Logic: it may not remember a port that comes and goes, and then the
  IAC buses are the better choice.

## Choices made

- **It opens maximized the first time, and then the way it was left**, full screen included. The plan
  said full screen; opening that way always would be in the way while setting up Logic.
- **No updater.** It needs signing keys and published releases. A new version is a new download.
- **No paid signing.** The Mac app has the free "ad-hoc" signature, without which it wouldn't start on
  an Apple chip. So both systems warn the first time, and macOS probably asks for the camera again after each
  new version.
- **Signs and settings are the app's own**, separate from the browser's. Move signs with "Save to
  file", which saves to Downloads, and "Load file".

## For other branches

- `gig-ready`: the installed app has all its files inside, so it needs no service worker. Changes to how
  the app recovers from a lost MIDI port apply here too, because the ports look the same.
- Never use `confirm()`, `alert()` or `prompt()`: a Mac window ignores them. Use `services/askFirst.ts`.
- `services/platform.ts` says where the app runs, for wording such as "this browser".

## To check on a Mac

1. It opens, after System Settings, Privacy & Security, Open Anyway.
2. The camera is asked for once and hand signs work. Compare how quickly with Chrome.
3. Logic hears "Bandmate" and can send its clock to "Bandmate Clock".
4. Music carries on for ten minutes with Logic covering the window.
5. Kazoo listens.
6. Deleting a sign asks first.
