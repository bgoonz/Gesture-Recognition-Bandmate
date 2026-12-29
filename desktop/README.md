# Bandmate, installed

The app from [`../app`](../app/README.md) in a window of its own, for Mac (macOS 14 or later) and Windows,
with native MIDI. Why it is built this way, and what is still untested:
[docs/architecture/desktop-app.md](../docs/architecture/desktop-app.md).

## Get it without building

On GitHub, open Actions, Desktop app, the newest run, and take the file for your system from Artifacts
(you have to be signed in). The app isn't signed with a paid certificate, so the first time:

- **Mac:** open it, then go to System Settings, Privacy & Security, and press Open Anyway.
- **Windows:** press More info, then Run anyway.

## Build it

You need [Rust](https://rustup.rs), Node, and [Tauri's list for your system](https://v2.tauri.app/start/prerequisites/).

```sh
cd app && npm install
cd ../desktop && npm install
npm run dev      # the app in a window, following changes in app/
npm run build    # the installer, in target/release/bundle/
```

On Linux this also needs `libasound2-dev`.

## Layout

| Folder | What |
|---|---|
| `midi/` | Plays each message at its time and never leaves a note hanging. No window in it, so it is tested alone |
| `src-tauri/` | The window, permissions, and the four commands the page can use (`src/midi.rs`) |
| `test/` | Runs the real app in a window and checks what comes out of a pretend MIDI port |
| `icon.svg` | The icon. `npm run icons` makes the other sizes; keep only the ones named in `tauri.conf.json` |

The page's side of it is `app/src/services/native/`.

## Test it

```sh
npm test              # midi/: any system
npm run test:window   # the app itself: Linux only
```

The window test needs `webkit2gtk-driver`, `xvfb`, `dbus-x11` and `cargo install tauri-driver`. It takes about two minutes.
