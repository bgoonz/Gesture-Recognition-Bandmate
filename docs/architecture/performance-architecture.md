# Performance and bug-prevention architecture

Dec 21, 2026 · research pass for the React refactor

The drummer is playing while he uses this app. The failures that matter most are the ones he
hears or has to think about: a chord that lands late or off the bar, a note that never stops, a
pattern that stutters, a UI that freezes, music that fades out on its own. This doc looks at how
the app should be built so those don't happen, checks the current code against that, and lists
what to do now (during the React refactor) and what can wait.

Things marked **(unverified)** come from a single source, an old source, or reasoning that
hasn't been tested on the drummer's Mac yet. Check them before relying on them.

## Summary: top recommendations, by impact

1. **Send quantized changes with Web MIDI timestamps, before the bar, instead of when the bar
   arrives.** Today chord, drone and chord-off changes are sent with no timestamp from inside
   the clock callback, so they land *after* the downbeat by however late the main thread is.
   The bar time is known well ahead, so schedule it: `output.send(bytes, timeAt(bar))` from a
   lookahead scheduler, the same pattern `PatternPlayer` already uses. This is the cheapest big
   win for "lands on the bar".
2. **Fix panic so it can't leave stuck notes.** Notes already queued with future timestamps
   (up to 60 ms of rhythm pattern notes) play *after* the panic's note-offs and All Notes Off,
   and then hang. Send the panic twice: now, and again just after the end of the lookahead
   window. Also panic on `pagehide` and on Vite HMR dispose. Never panic on `blur`.
3. **Handle a hidden or covered browser window.** When Logic goes full screen over Chrome, the
   page is likely reported as hidden. Then `requestAnimationFrame` stops, so the camera
   watchdog decides the camera is lost and **fades the music out**, and the 5 ms / 15 ms
   `setInterval` schedulers are throttled to about once a second. Treat "hidden" as its own
   state (not camera loss), drive the schedulers from a worker-based ticker, and tell the
   drummer in setup to keep the app visible (second screen or side by side).
4. **Move hand tracking off the main thread into a Web Worker.** `detectForVideo` runs
   synchronously on the main thread today. Web MIDI only exists on the main thread, so every
   millisecond of inference delays MIDI clock handling and scheduling. A vision worker
   (frames in, a few hundred bytes of results out) leaves the main thread for MIDI, the clock
   and React.
5. **Keep the real-time core as plain TypeScript outside React, and keep per-frame data out
   of React.** The current `Bandmate` class already does this well. Keep it that way in the
   refactor: React reads a UI store at a throttled rate; the skeleton, beat lights and knob
   meters are drawn from refs or transient store subscriptions, not React state.
6. **One clock, one time base.** All timing in `performance.now()` milliseconds, owned by the
   `ClockRouter`. Every output (Web MIDI, Tone.js) takes a target time in that base and converts
   it at the edge. Add a per-output latency offset and a user "nudge" in ms.
7. **Silence the browser synth when Logic is the voice.** `BrowserSynth` gets every message
   and keeps rendering (reverb, chorus, fat saw voices) while only muted. Disconnect it or
   suspend the `AudioContext` when the DAW port is active: free CPU on the machine that also
   runs Logic.
8. **Throttle the MIDI log.** Every note a rhythm pattern plays is decoded and logged, and the
   log copies a 400-entry array into the store every 80 ms, so React re-renders the log ~12
   times a second while patterns run. Use a ring buffer and only render the log when it is open,
   or pause it in Play mode.
9. **Build a perf HUD and a replay test harness early.** Inference ms, camera fps, MIDI
   lateness and clock jitter on a hidden HUD; recorded landmark fixtures replayed through the
   classifier, gate and engine with a fake clock and a fake MIDI sink. These catch regressions
   before a gig does.
10. **For a Mac desktop app, plan the MIDI and timing path in Rust.** WKWebView (Tauri on
    macOS) has no Web MIDI. A polyfill plugin exists but is early; the robust design is a small
    Rust MIDI scheduler (midir + CoreMIDI) that owns the clock and the timed sends, with the web
    UI sending "do X at bar N" commands. Electron avoids the problem entirely at a size cost.

## Measured, Dec 23, 2026: why the music was choppy

Measured in a test browser with a fake camera and no graphics card, so hand tracking is far slower
than on a real laptop. Treat these as causes and proportions, not as the laptop's own numbers.

| Setup | Hi-hats missed in 15 s |
|---|---|
| Before: hand tracking on the page | 6 of 17 |
| Before: hand tracking off | 0 of 45 |
| Before: page stuck 100 ms, three times a second, no tracking | 10 of 45 |
| Now: same stuck page | 0 of 46 |
| Longer head start, hand tracking still on the page | 3 of 46, and 10 notes up to 40 ms late |
| Now: hand tracking in a worker | 0 of 45, none late |

- **Notes were dropped.** They were sent 60 ms ahead, and any that came due while the page was
  busy for longer were skipped. They now go out 150 ms ahead, notes up to 40 ms late still play, and
  patterns carry on after a long stall instead of going quiet until the next bar.
- **The browser synth was heavy.** The audio thread used about 68% of a core with drums and chords,
  28% in silence, mostly from drum synthesizers that never switch off. Each drum sound is now
  recorded once at the start: 48% playing, 7% in silence. The sound buffer is 40 ms instead of 10 ms.
- **Then the synth was rebuilt on plain Web Audio nodes** (`services/{instrument,effects}.ts`), with
  the same loudness and tone. Tone.js drives every voice's settings sample by sample, which is what
  cost so much. Pad, keys, bass and drums together went from 47% of a core to 10%, and with every
  part playing from 56% to 12%. Tone.js now only makes the drum recordings.
- **Hand tracking now has its own thread** (item 4 above): `services/visionWorker.ts`, with the page as
  the fallback. MediaPipe 1.5.0 works in a module worker with `FilesetResolver.forVisionTasks(path, true)`;
  without `true` it fails with "ModuleFactory not set".

- **Recorded instruments cost less than the synth** (Dec 29, 2026). Thirty seconds of drums, percussion, bass
  line, chord bass and riff took about 1.75 s to render with the recordings and 3.1 s with the synth, in the
  same test browser. Playing a recording is one source and one volume; a synth note is up to two oscillators and
  two filters. The cost is memory: about 55 MB once decoded. Not yet measured on the laptop.

### On Bryan's laptop (Intel UHD 620)

20-second runs with drums and a chord loop. "Played" is how far the audio clock got; below about
97% there are audible gaps.

| Version | Hi-hats sent, quiet | Hi-hats sent, 4 busy processes | Played |
|---|---|---|---|
| Before the MIDI log fix | 145 of 181 | 139 of 183 | 54% quiet, 68% busy |
| After it | 180 of 180 | 180 of 180 | 57% quiet, 66% busy |

- **The on-screen MIDI log held up the page.** It drew 400 lines again four times a second, over half
  of the page's time in a development build. Lines now stay as they are, and it keeps 150.
- **Hand tracking's first picture takes 10 to 18 s there**, so it now happens while loading.
- **"Played" was measured on battery**, with the old synth. The same laptop played 98 to 100% earlier
  while plugged in. A production build was no better (40% and 68%), and neither was turning hand
  tracking off, which is why the synth was rebuilt.
- **With the rebuilt synth it keeps up.** On battery, "played" went from about 71% to 100%, in a
  production build too. Plugged in, in Chrome, two 10-second runs sent 30 of 30 hi-hats and played
  100%, with the processor already 78% and 100% busy.
- **Measure in installed Chrome, not Playwright's Chromium.** On this laptop Chromium takes 0.7 to
  1.6 s per hand-tracking picture, against 30 to 40 ms in Chrome, and that load can make drum notes
  late. The script is `app/scripts/measure-audio.mjs`.

## Latency budget: where the time actually goes

Before optimizing, it helps to see which parts matter. Rough numbers for one sign (unverified
on the drummer's machine; measure with the HUD in section 9):

| Stage | Typical | Notes |
|---|---|---|
| Camera exposure, capture, USB, decode | 30–80 ms | Webcam-dependent; 30 fps means up to 33 ms just waiting for the next frame |
| Hand landmarker inference | ~5–20 ms | GPU delegate; two hands cost more than one (unverified for his Mac) |
| Features, k-NN, gate | < 1 ms | Small |
| **Dwell (hold-to-confirm)** | **200–250 ms** | By design: prevents false triggers |
| **Quantize to next bar** | **0–2 s at 120 BPM** | By design: lands on the bar |
| Web MIDI → IAC → Logic → audio out | a few ms + Logic's buffer | Logic at 64–128 samples is 1.5–3 ms per buffer |

For chords, drones and patterns the music waits for the bar anyway, so raw recognition
latency is mostly hidden. **What the drummer hears is precision**: does the change land
exactly on the downbeat, every time, and does nothing stutter. That's why the top items are
about scheduling ahead, jitter and robustness, not about shaving inference ms. Recognition
latency matters for the continuous knobs (hand height and tilt), where 50 ms vs 100 ms is
noticeable, and for "unquantized" mode.

## Target architecture

```
                ┌───────────────────────── main thread ─────────────────────────┐
 camera ──▶ <video> ──rVFC──▶ frame pump ──(ImageBitmap/VideoFrame, transfer)──┐ │
                │                                                              │ │
                │  React UI  ◀── UI store (zustand, ≤ 15 Hz, coarse values)    │ │
                │     ▲          ▲ transient subscribe (canvas, meters)        │ │
                │     │          │                                             │ │
                │  Bandmate core (plain TS, no React)                          │ │
                │   intents ─▶ engine ─▶ Scheduler (lookahead, timestamps) ───▶ Web MIDI out ─▶ IAC "Bandmate" ─▶ Logic
                │                           ▲           │                     │ │
                │              ClockRouter ─┘           └──▶ BrowserSynth (only when no DAW)
                │     ▲ MIDI clock in (IAC "Bandmate Clock")                   │ │
                │     ▲ ticks from timer worker (never throttled)              │ │
                └─────┼──────────────────────────────────────────────────────┼─┘
                      │                                                      ▼
          ┌── timer worker ──┐                          ┌──────── vision worker ────────┐
          │ setInterval 10 ms │                          │ HandLandmarker (GPU, WebGL2 on │
          │ postMessage tick  │                          │ OffscreenCanvas) ─▶ features   │
          └───────────────────┘                          │ ─▶ k-NN ─▶ result (small,      │
                                                         │ Float32Array, transferred)     │
                                                         └────────────────────────────────┘
          audio thread: Tone.js / Web Audio render (fallback only); later an AudioWorklet
          mic tap for Kazoo, feeding a speech worker.
```

Rules that go with the diagram:

- **Main thread jobs:** Web MIDI I/O (it can't live anywhere else), the clock, the scheduler,
  the engine, React. Nothing slow and nothing per-pixel.
- **Vision worker jobs:** inference and everything derived from landmarks that is cheap and
  pure (features, motion speed, classifier). Whether the gate (dwell, cooldown) lives in the
  worker or on the main thread is a judgment call; keeping it on the main thread keeps all
  "decisions" in one place and is easier to test with the same fake clock. Recommended: main.
- **Time:** every timestamp is `performance.now()` ms. The worker's `performance.now()` has a
  different time origin from the page's, so convert with `performance.timeOrigin` when passing
  frame times across.
- **Data:** small, typed, transferable. 2 hands × 21 landmarks × 3 floats = 126 floats per
  frame, plus handedness and scores. Send a `Float32Array` and transfer its buffer.

## 1. Vision pipeline

### Current code
- `services/handTracker.ts`: VIDEO mode, `detectForVideo(video, performance.now())`, GPU with CPU
  fallback, local assets with CDN fallback, `reset()` closes the landmarker. All fine.
- `Bandmate.loop` runs on `requestAnimationFrame` and skips frames where `video.currentTime`
  hasn't changed. Good: no double inference on a 60 Hz display with a 30 fps camera.
- Inference, drawing, classification, gate and store updates all run in the same rAF callback
  on the main thread.

### Recommendations
**Use `requestVideoFrameCallback` (rVFC) instead of rAF for the frame pump.** It fires once per
new camera frame and gives frame metadata (`mediaTime`, `presentedFrames`, and for camera
streams in Chrome a capture time), which is what you want for timing and for measuring
end-to-end latency. Supported in Chrome, Edge, Safari 15.4+ and Firefox 132+. Keep the
`currentTime` de-dupe as a fallback. Like rAF, rVFC is tied to rendering, so it also stops
when the page is hidden (see section 11).

**Move inference into a dedicated worker.** The MediaPipe web guide itself suggests running
`detect()`/`detectForVideo()` in a worker to avoid blocking the main thread. Findings from the
installed bundle (`@mediapipe/tasks-vision` 1.5.0):
- The wasm loader tries `importScripts` and, if that throws a `TypeError` (module workers),
  falls back to dynamic `import()`. So a Vite module worker (`new Worker(new URL(...),
  { type: "module" })`) should load it. Older versions were known to break here; this one
  appears to handle it **(verify with a spike)**.
- GPU in a worker needs WebGL2 on an `OffscreenCanvas`. The bundle has a check that treats
  Safari below 17 as having no usable `OffscreenCanvas`. Chrome and Edge are fine.
- Inputs are `TexImageSource`, which includes `ImageBitmap` and `VideoFrame`, so either can be
  transferred in.
- Give the worker absolute URLs for the wasm folder and model (or fetch the model on the main
  thread and pass `modelAssetBuffer`), since relative paths resolve against the worker script.

**How to get frames to the worker.** Options, simplest first:

| Option | How | Support | Notes |
|---|---|---|---|
| `createImageBitmap(video)` per frame, transfer | rVFC on main → bitmap → `postMessage(…, [bitmap])` | Everywhere | A GPU-side copy in Chrome, cheap. Worker must call `bitmap.close()` |
| `new VideoFrame(video)`, transfer | Same, with WebCodecs | Chrome, Edge, Safari 16.4+ | Must `close()`; unclosed VideoFrames stall the camera pipeline |
| `MediaStreamTrackProcessor` in the worker | Track or its `readable` stream moves to the worker; worker reads `VideoFrame`s | Chrome/Edge; Safari 18+ worker-only per caniuse, with a conflicting 2025 report; not Firefox | No main-thread involvement per frame at all, and may keep running while the page is hidden **(unverified)** |

Start with the `ImageBitmap` path: it works on every target, the main thread only does a
`createImageBitmap` per frame, and it keeps the `<video>` element as the one thing shown on
screen. Consider `MediaStreamTrackProcessor` later if profiling shows the per-frame main thread
work matters, or if keeping recognition alive while hidden turns out to be valuable.

**Backpressure: one frame in flight.** Only send a new frame when the worker has answered the
previous one; otherwise close the new bitmap and skip. Without this, a slow frame builds a
queue and latency grows without bound.

**Comlink or not.** The per-frame protocol is two messages (`frame`, `result`). A hand-written,
typed `postMessage` protocol (a discriminated union in a shared `visionProtocol.ts`) is simpler
and has no per-call Promise or proxy overhead. Comlink is fine for the slow control calls
(`init`, `setSigns`, `setOptions`) if wanted, but not needed.

**Run the classifier in the worker or not?** The k-NN is fast. Either works; the win from
moving it is small. Keep the classifier pure and importable from both sides so the decision is
easy to change.

**GPU vs CPU delegate.** Keep GPU first with CPU fallback (current code). Log which one loaded
in the HUD. If the GPU context is lost (driver reset, sleep), MediaPipe throws on the next call;
the existing "reset and reload" path in `Bandmate.loop` handles that. In a worker, do the same:
the worker reports `error`, the main thread terminates it and starts a fresh one (section 11).

**Settings that trade accuracy for speed.** `numHands: 2` costs more than 1. If he only ever
signs with one hand, offer a "one hand" setting. A 640×480 camera request instead of 1280×720
reduces upload and copy cost; the landmarker resizes internally anyway **(measure: accuracy
at distance may drop)**.

## 2. Audio (the browser synth fallback)

### Current code
- `services/browserSynth.ts` is a Tone.js graph built once in `start()`, with
  `lookAhead = 0.02`. Notes arrive as MIDI bytes plus an optional `performance.now()`
  timestamp, converted to `Tone.now() + (ts - performance.now())/1000`. That mapping is
  reasonable for a fallback.
- The synth receives every message even when Logic is the voice, and is only muted.
- Piano samples load from `tonejs.github.io`. `start()` waits up to 15 s for them before the
  camera starts. Offline at a gig, that is a 15 s delay before anything works.

### Recommendations
- **Keep Tone.js for the fallback.** It is not on the performance path when Logic plays, and
  rewriting it in raw Web Audio buys nothing. Tone's own context clock already ticks from a
  worker by default (`clockSource: "worker"`), so it isn't hurt by timer throttling the way
  plain `setInterval` is.
- **Turn it off when the DAW is the voice.** When a DAW port is selected and "mute browser
  sound" is on, don't route messages to it at all, and `suspend()` the context (resume on
  switch back). A muted Tone graph still renders every voice and the convolution reverb.
- **Self-host the piano samples** (like the MediaPipe assets in `public/`), and don't block
  `start()` on them: start with the FM keys, swap in the sampler when it loads.
- **Better time mapping (later):** `AudioContext.getOutputTimestamp()` gives a
  `{contextTime, performanceTime}` pair, the right way to map `performance.now()` to audio time,
  and `outputLatency` says how late the speaker is. Both are supported in current Safari
  (`outputLatency` since 18.4) but have had accuracy bugs on Apple devices **(unverified now)**.
- **AudioWorklet** is only needed for custom DSP or for the Kazoo mic tap (wake-word frames).
  For Kazoo: capture in an `AudioWorkletProcessor`, copy 10–20 ms blocks into a ring buffer,
  and run the wake word in a worker. A `SharedArrayBuffer` ring buffer needs cross-origin
  isolation (COOP/COEP headers), which in turn requires every cross-origin asset to send CORS
  or CORP headers. Another reason to self-host every asset. `postMessage` of small blocks from
  the worklet is fine without isolation.
- **No allocation in audio callbacks.** Only relevant once there is an AudioWorklet: preallocate
  buffers in the constructor, no closures, arrays or strings inside `process()`.

The classic "A Tale of Two Clocks" pattern (a coarse JS timer that schedules events a little
ahead on a precise clock) is exactly what Tone's Transport does, and what the app's
`PatternPlayer` does with Web MIDI timestamps. Section 3 applies it to everything.

## 3. MIDI timing

### Current code
- `PatternPlayer.tick()` (every 15 ms) schedules each 16th note 60 ms ahead with
  `send(bytes, at)`. That is the right pattern.
- `BandmateMidiEngine.send()` passes **no timestamp**. Quantized chord, drone and chord-off
  changes run inside `clock.schedule(fn, "bar")`, which runs `fn` *when the bar has already
  arrived*: in `InternalClock.tick` (5 ms timer, so 0–5 ms late plus main-thread delay) or in
  `MidiClock.handle` when the bar's clock tick is received (IAC delivery plus event dispatch
  delay plus any long task). The change sounds after the downbeat by a variable amount.
- `MidiClock` counts `ticks++` *before* checking the bar. If Logic's first `0xF8` after
  Start marks the downbeat (which is how MIDI clock is usually read), the count is one tick
  ahead and bar callbacks fire one tick (about 21 ms at 120 BPM) **early** relative to the
  extrapolated `timeAt()`. The two effects partly cancel by accident. **(Verify with a
  loopback test against Logic; see section 8.)**
- `MidiClock.tickMs` is a moving average of the last 48 intervals. OK for tempo display;
  jittery receive times feed straight into the bar-time prediction.
- On panic, already-queued future notes are not cancelled (see item 2 in the summary).

### Recommendations
**One scheduler for everything time-based.** Replace "run fn at the bar" with "emit these
messages at beat position P". A `Scheduler` keeps a small queue of `{beat, messages}` and, on
each tick, sends everything whose time falls inside the lookahead window with
`send(bytes, clock.timeAt(beat))`. Chord changes, drones, patterns and the "next" UI all go
through it. The engine stays testable: it produces timestamped messages into a `MidiSink`.

**Lookahead size.** Big enough to ride out main-thread hiccups, small enough that a panic is
still effective and a tempo change doesn't leave already-sent notes in the wrong place.
50–100 ms is a reasonable start; measure lateness with the HUD and adjust. Web MIDI has a
`MIDIOutput.clear()` to drop queued messages, but browser support is uneven
**(unverified for Chrome)**, so don't rely on it; send the panic twice instead (now, and at
now + lookahead + 10 ms).

**Predicting the bar from MIDI clock.** Instead of extrapolating from the last tick with the
average interval, fit a line through recent `(tickIndex, timeStamp)` pairs (least squares over
the last 24–48 ticks) and predict `timeAt(bar)` from the fit. This filters receive jitter and
main-thread delay out of the prediction. Reset the fit on Start, Continue, Song Position and
any big gap. Write it as a pure function with tests.

**Timestamps from `MIDIMessageEvent.timeStamp`.** The current code already uses the event
timestamp, not `performance.now()` at handling time. Keep that: it is closer to the arrival
time even when the handler runs late **(how close depends on Chrome internals; unverified)**.

**Note-off safety (stuck notes are the worst failure):**
- The engine already tracks what it holds per role and sends All Notes Off (CC 123) on all
  contract channels in `panic()`. Keep that, and also track pattern notes that are *queued but
  not yet played*.
- Panic twice (above). Make "Stop" and "Panic" send to the DAW port even if the UI is in a
  weird state; nothing should be able to throw before the note-offs go out.
- Panic on `pagehide` (and `beforeunload` as backup) and in `import.meta.hot.dispose()` in
  dev. A reload or HMR update during a session currently leaves Logic holding notes. Whether
  messages sent during `pagehide` always get out before the page dies is **unverified**; test it.
- Do **not** panic on `blur` or `visibilitychange`: the drummer clicking into Logic must not
  stop the music.
- On MIDI output reconnect (`onstatechange`), the engine's `held` list says notes are sounding
  that Logic never heard (or still holds). Panic the port when it reappears, then re-send the
  current chord/drone at the next bar.
- A browser crash or a killed tab cannot send anything. In the desktop app the Rust side can
  send All Notes Off when the webview dies; in the browser, Logic's own panic (or a Learned
  foot switch to "stop all") is the backstop. Mention it in the gig checklist.

**MIDI clock out.** Not needed while Logic is the master. If the app ever leads (tap tempo,
following the drummer), generating 24 ppqn clock from JS via timestamped sends is possible
(schedule ticks ahead like notes), but Logic can't follow external clock anyway (see
logic-integration.md), so skip it.

**Permissions.** Chrome now shows a permission prompt for all Web MIDI access (since Chrome
124), not just SysEx. Ask for it during setup, not mid-performance.

**Safari and WKWebView have no Web MIDI.** Options in section 10.

## 4. Timing architecture overall

- **Single source of truth.** `ClockRouter` is the only thing that maps beats to
  `performance.now()` ms. Nothing else calls `setTimeout` to make music happen.
- **Three kinds of event, three paths:**
  1. *Quantized* (chord, drone, pattern start/stop): scheduled at a beat, sent ahead with a
     timestamp.
  2. *Immediate* (panic, unquantized mode, scene triggers that Logic quantizes itself): sent
     now with no timestamp.
  3. *Continuous* (knob CCs from hand height/tilt): sent now, rate-limited (the current
     40 ms / 2-step limit in `steerKnobs` is sensible), optionally smoothed with a
     One Euro filter to cut landmark jitter without adding much lag.
- **Latency compensation.** Each output gets an offset in ms: the browser synth's
  `outputLatency`, and for Logic a user "nudge" setting (positive or negative) to align what he
  hears with his playing. Apply offsets by shifting the send timestamp, never by moving the
  musical grid.
- **Clock switching.** When Logic's transport stops, the router falls back to the internal
  clock, whose beat position is unrelated. `PatternPlayer` already re-bases on a jump; the new
  scheduler must do the same for queued chord changes (current behavior: a stopped transport
  flushes pending changes immediately, which is a good rule to keep).
- **Measuring gesture-to-sound latency.** Two ways:
  - *Software:* stamp each frame with its capture time (rVFC metadata), carry it through the
    worker result, and record `send time − capture time` for each fired intent, plus
    `actual send − target time` for scheduled ones. Show p50/p95 in the HUD.
  - *Physical, once on the Mac:* film the hand and listen to Logic's output with a phone in
    slow-motion mode (240 fps ≈ 4 ms resolution), set quantize to "none", count frames from the
    hand settling to the sound. Repeat after big changes.

## 5. React with 30–60 fps data

### Current code
Already in good shape: `Bandmate` owns the loop, clocks and MIDI outside React (created in
`main.tsx` before the root renders, so StrictMode's double effects don't duplicate it). The
overlay is drawn straight onto a canvas. HUD updates are gated (only when the sign, detail or
>4% of progress changes). Components read with narrow selectors.

Spots that will cost frames:
- `recording` is written to the store **every frame** during a recording, and `Stage`
  subscribes to it, so the whole `Stage` subtree re-renders at camera rate while training.
- The MIDI log (see summary item 8).
- `knobs` is a new array on every knob change (up to 25 Hz) and re-renders `NowPanel`.

### Recommendations
- **Rule:** per-frame values never go into React state. They go to (a) a canvas drawn
  imperatively, (b) a DOM node updated through a ref (e.g. `style.width` of a meter), or
  (c) a store that components read through a *transient* subscription.
- **zustand transient updates:** `useAppStore.subscribe(selector-free listener)` inside a
  `useEffect`, writing to a ref or the DOM, with no re-render. zustand's docs describe exactly
  this for "often occurring state-changes". Use it for the dwell progress bar, knob meters and
  beat lights.
- **Split the store:** a slow UI store (settings, library, ports, mode, status, log) and a fast
  "live" store (hud, beat, knobs, recording progress) that is read transiently. Or keep one
  store and be disciplined; two makes the rule harder to break.
- **Selectors:** select primitives, or use `useShallow` for small objects/arrays. Never
  select the whole state.
- **`useSyncExternalStore`** is what zustand uses under the hood; use it directly only if a
  non-zustand source (e.g. the `Bandmate` object's own emitter) needs to feed React.
- **Signals (Preact signals, etc.):** not needed. zustand transient subscriptions plus refs
  cover the same ground without a second reactivity model.
- **React Compiler:** optional. It removes manual memoization but does nothing for the real
  risk here (too many store writes). Don't adopt it during the refactor.
- **StrictMode:** keep it. It double-runs effects in dev, which is how leaks get caught. Every
  effect that subscribes, opens a stream or starts a worker must clean up (section 7).
- **Profile with React DevTools Profiler** ("highlight updates" in Play mode should show
  almost nothing flashing except the badge and beat lights).

## 6. State management for real time

- **Engine core:** plain TS classes/functions, no React, no DOM: classifier, gate, engine,
  clocks, scheduler, pattern player. Inject `now()` and the `MidiSink`. Already the case for
  `core/`; keep `Bandmate` as the only glue that touches the DOM, Web MIDI and the store.
- **Event bus vs store.** Use a store for *state* the UI shows; use direct method calls or a
  tiny typed emitter for *events* inside the core (sign fired, beat, transport change). Don't
  route core-to-core events through the store: it adds a render-scheduling hop and makes
  timing depend on React.
- **Mutable hot path, immutable UI snapshots.** In the per-frame and per-tick code, reuse
  objects and typed arrays (`Float32Array` for landmarks and features). When publishing to the
  UI store, publish new small immutable objects, at a throttled rate.
- **Ring buffers** for anything that grows: the MIDI log, latency samples for the HUD, tick
  intervals in `MidiClock` (currently `push`/`shift` on an array, fine at 48 entries but a
  fixed ring is simpler and allocation-free).

## 7. Memory leaks and GC jank

### What to watch in this codebase
| Resource | Risk | Rule |
|---|---|---|
| `MediaStream` tracks | Camera light stays on, device busy after a restart | `openCamera` already stops old tracks. Also stop them on `pagehide` and when the view unmounts |
| `ImageBitmap` / `VideoFrame` per frame (after the worker move) | GPU memory grows fast, camera can stall | `close()` in a `finally` in the worker, and close skipped frames on the main thread |
| Vision worker | Duplicate workers under StrictMode or HMR | Create it in the core, not in a component; `terminate()` on dispose |
| `HandLandmarker` | Wasm/GPU memory | `close()` on reset (already done) |
| Tone nodes | Built once; fine. If presets ever rebuild the graph, `dispose()` the old nodes |
| MIDI listeners | `midimessage` listeners on old inputs | `pickClockInput` already removes the old one. Keep that pattern |
| Timers | `setInterval` watchdog in `init()` and the clock timers never cleared | Give `Bandmate` a `dispose()` that clears all of them (needed for HMR and tests) |
| `devicechange` listener | Added once, never removed | Same `dispose()` |

**Per-frame allocation.** MediaPipe allocates its result objects every frame and that's out of
our control; keep our own per-frame work light: `frameHands` builds arrays and objects for each
hand, which is fine at 30 fps but is the first place to pool if GC shows up in the profile.
Avoid string building per frame (the HUD `detail` strings are only rebuilt when they change,
which is good).

**How to detect:**
- Chrome DevTools Performance panel: record 60 s in Play mode with a pattern running; look for
  long tasks, GC events and frames over 16 ms. Memory panel: heap snapshots before and after
  10 camera restarts or 10 train/play switches, compare.
- **Long Animation Frames (LoAF)** via `PerformanceObserver({type: "long-animation-frame"})`
  in Chrome 123+ (not Safari). It reports *which script* made a frame long. Feed counts into
  the HUD; fall back to `longtask` where LoAF isn't available.
- `performance.measureUserAgentSpecificMemory()` gives total page memory but needs
  cross-origin isolation; `performance.memory` (Chrome only, non-standard) is enough for a
  soak-test trend line.

## 8. Testing

**Built Dec 29, 2026** (except the latency benchmark, which needs a loopback port on a real machine):

- **Every note that starts also stops:** `src/bandmate/notesEnd.test.ts` plays random things through
  the whole app and keeps account of every note by the time it sounds. It found a real fault: Web
  MIDI can't take back a note sent ahead for the next bar, so a note-off sent "now" (the Stop sign,
  a chord change just before the bar) arrived before the note it was meant to end, and the note
  rang on. `core/midi/noteOrder.ts` now keeps messages about one note in order.
- **Recorded hands:** Settings, "Test my signs" records hand positions with what was asked for;
  `npm run replay-hands` and `npm test` replay them (`app/recordings/README.md`). No real
  recordings yet: the tests use computer-drawn hands.
- **Soak test:** `npm run soak` (30 minutes, or give the minutes). A computer-drawn hand makes
  signs while hand tracking works on the fake camera picture. It fails on growing memory, late
  notes, stuck notes, errors or missed signs.

The plan was:

Already in place: vitest unit tests for clocks, engine, rhythm player, classifier, theory and
vocabularies, with injected `now()`. Good base. Add:

- **Fake MIDI sink that records `(bytes, timestamp)`**, so tests can assert *when* things are
  sent, not just *what*. Key cases: chord change scheduled for the bar time with a timestamp;
  panic during a running pattern leaves no note-on without a later note-off on any channel;
  every note-on has a matching note-off after any sequence of intents (a property-style test
  over random intent sequences is cheap and catches stuck notes).
- **MIDI clock tests** with synthetic tick streams: steady, jittery (±2 ms noise), tempo
  change, Stop/Continue, Song Position Pointer. Assert the predicted bar time error stays
  under a bound.
- **Landmark fixtures:** record `HandLandmarkerResult` per frame plus its timestamp to JSON
  during real sessions (a dev-only "record fixture" button), with labels for what should fire.
  Replay them through features → classifier → gate → engine with a fake clock. This tests
  recognition changes without a camera, deterministically, in Node.
- **Playwright end-to-end with a fake camera:** Chromium flags
  `--use-fake-device-for-media-stream`, `--use-file-for-fake-video-capture=hand.y4m` (convert a
  short clip with ffmpeg) and `--use-fake-ui-for-media-stream`. Assert that the app reaches
  "running", detects a hand and fires a sign. Headless GPU behavior varies, so run headed (or
  under xvfb) if the GPU delegate fails **(unverified)**. Web MIDI can be stubbed by
  injecting a fake `navigator.requestMIDIAccess` with `page.addInitScript`.
- **Latency and jitter benchmark:** a loopback port (IAC on the Mac, loopMIDI on Windows):
  schedule 200 notes at known times, read them back on an input, and report the
  `received − target` distribution. Run it with and without a vision load. This also settles
  the MIDI clock off-by-one question when pointed at Logic's clock.
- **Soak test:** Playwright runs Play mode with the fake camera and a pattern for 30–60
  minutes, sampling memory and LoAF counts every minute. Fail on steady growth.

## 9. Profiling and observability

**Built Dec 29, 2026.** The light is in the corner of the video, with a few words only when there is
something to do. H opens the numbers. "Save diagnostics" (there, and in Settings under Rehearsal
log) saves the last ten minutes of numbers, the rehearsal's log, the MIDI log and the setup to a
file, without pictures, sound or the AI key. The limits for amber and red are in
`core/health/health.ts`; they are first guesses until they have been seen on the drummer's laptop.

The plan was:

- **In-app perf HUD**, hidden behind a key (the drummer should never need it): camera fps,
  inference ms (p50/p95), frames dropped by backpressure, main-thread long frames per minute,
  MIDI send lateness (actual minus target), clock tick jitter (std dev of intervals), clock
  source and BPM, GPU or CPU delegate, audio context state.
- **One health dot for the performer:** green / amber / red from the same numbers. Minimal
  cognitive load: he only needs to know "fine" or "look at the laptop".
- **`performance.mark`/`measure`** around inference, classification, scheduling and store
  publishing. They show up in the DevTools Performance timeline, so a recording explains
  itself.
- **Session log for later:** keep the last few minutes of HUD stats and errors in memory and
  offer "save diagnostics" after a rehearsal (and Sentry later, per hosting-plan.md).

## 10. Tauri implications

**Built since:** [the installed app](desktop-app.md) says what was found for the points marked unverified here.

| Capability | Windows (WebView2, Chromium) | macOS (WKWebView, WebKit) |
|---|---|---|
| Camera `getUserMedia` | Works; handle permission in the host | Works with `NSCameraUsageDescription`; reports of repeated or double prompts (app + webview) in wry/Tauri issues **(check current status)** |
| Web MIDI | Chromium has it; WebView2 has a SysEx permission kind; plain access behavior in WebView2 **unverified** | **None**. Needs a plugin or native code |
| WebGL2 on OffscreenCanvas in a worker | Yes | Safari 17+ level WebKit |
| WebGPU | Yes | Safari 26 level WebKit |
| `requestVideoFrameCallback` | Yes | Yes (15.4+) |
| `MediaStreamTrackProcessor` | Yes | Worker-only, 18+ **(conflicting reports)** |
| AudioWorklet | Yes | Yes |
| LoAF | Yes | No |

**MIDI on macOS, options:**
1. **`tauri-plugin-midi` (0.2.0)** injects a Web MIDI polyfill backed by `midir`. It forwards
   the `send()` timestamp to Rust as an epoch time, but whether the Rust side waits for it is
   not clear from the polyfill **(unverified)**; the crate calls itself early work. Fastest to
   try, keeps the web code unchanged.
2. **Own Rust MIDI core (recommended for the desktop app):** `midir` (CoreMIDI on macOS, WinMM
   on Windows) in a Rust thread that owns: the clock input with CoreMIDI timestamps, the
   bar-time prediction, the outgoing timed queue, and panic. The web UI sends commands like
   `setChord(degree, atBar)` and `panic()`; Rust sends back beat/tempo updates at a low rate
   for the UI. `midir` sends immediately, so the Rust thread does the waiting (sleep to ~2 ms
   before, then spin) or uses CoreMIDI's own timestamped send. This takes IPC and webview
   throttling off the timing path completely, and lets Rust send All Notes Off if the webview
   dies.
3. **Local bridge** (a tiny native or Node process speaking WebSocket, browser → bridge →
   CoreMIDI). Works in Safari today too, but adds a process to start at the gig. Only if the
   browser-on-Mac route must support Safari.
4. **Electron instead of Tauri:** bundled Chromium, so Web MIDI, camera and timing behave
   exactly like Chrome. Costs ~100 MB+ and more RAM; removes every row of the macOS column
   above. Worth keeping as the fallback if option 2 is too much work.

**IPC latency.** Tauri `invoke` and events are asynchronous and cross a process boundary;
the exact cost wasn't found in primary docs **(measure it)**. Design so IPC is never on the
timing path: commands carry the *musical target time*, and Rust schedules. Use Tauri
channels for streaming updates back.

**Code sharing.** Keep the `MidiSink` / `Clock` interfaces as the seam: in the browser they
are backed by Web MIDI and the JS scheduler; in Tauri on macOS by Rust commands. The
React UI and the vision worker don't change.

**Also check in the desktop app:** macOS App Nap and webview throttling when the window is
covered by Logic **(unverified for WKWebView)**. If timing lives in Rust, this only affects
recognition, not the music.

## 11. Fault tolerance during a performance

| Failure | What should happen | Current code |
|---|---|---|
| Camera unplugged / ended | Hold or fade the music (setting), show one big message, auto-reconnect | Done: `cameraLost`, `devicechange`, retry timers |
| Camera frozen (no frames) | Same as above, after a timeout | Done via the 1 s watchdog, **but it misfires when the page is hidden** |
| Page hidden (Logic in front) | Keep music going; recognition pauses; show "app hidden" in the HUD, not "camera lost" | **Missing**: rAF stops → watchdog → fade out. Timers throttled |
| Vision worker crash or GPU loss | Terminate, restart worker (GPU, then CPU), keep music | Main-thread version done (`tracker.reset()`); redo for the worker with `onerror` + a heartbeat |
| MIDI port disappears | Switch to browser synth, tell him, resync on return | Done (`gig-ready`): the chord, drone and knobs start again on this computer, and again in Logic when the port is back |
| MIDI clock stops arriving mid-song | Fall back to internal clock at the last tempo | Done (`gig-ready`): after 500 ms without ticks the app's clock carries on at the same beat and tempo, and hands back after a beat of steady ticks. Nothing waiting for a bar notices. Ticks don't say where in the song they are, so after a long gap the bar line is only as good as the tempo measured before it: Stop and Play in Logic sets it exactly |
| Long main-thread stall | Already-scheduled notes still play (timestamps); nothing new until it recovers | Only patterns are pre-scheduled today |
| Exception in the frame loop | Catch, reset, continue | Done |
| Network gone (gig) | Everything works | Mostly: MediaPipe assets are local; piano samples are local too. On `gig-ready` the whole app is kept on the computer by a service worker |

**Hidden-page throttling, in more detail.** Chrome limits timers in hidden pages to about
once per second, and after 5 minutes hidden can limit them further to about once a minute,
unless the page was audible in the last 30 seconds (2020–2021 Chrome blog posts; current
thresholds **unverified**). With Logic as the voice, the page is silent, so it is not exempt.
Chrome on macOS and Windows reports a fully covered window as hidden (occlusion tracking).
Worker timers are not subject to these page-timer limits (this is why Tone.js ticks from a
worker), so a worker that posts a tick message every 10 ms keeps the scheduler alive. rAF and
rVFC still stop, so recognition pauses until the window is visible again. The simplest real fix
is operational: Chrome on its own display or side by side with Logic. Put that in the gig
checklist and show a warning when `document.visibilityState` becomes `hidden`.

## Do now, in the React refactor

- [x] Keep `Bandmate` (or a renamed core) outside React; created once in `main.tsx`; add a
      `dispose()` that clears every timer, listener, stream and worker.
- [x] Per-frame UI (skeleton, dwell bar, knob meters, beat lights, recording progress) through
      canvas, refs or transient store subscriptions. No per-frame `setState`.
- [ ] Narrow selectors everywhere, `useShallow` for objects; consider a separate fast store.
- [x] MIDI log: ring buffer, render only when visible, cap render rate (published 4 times a second, not at all while the window is hidden).
- [x] Panic on `pagehide`/`beforeunload` and in `import.meta.hot.dispose`. No panic on blur.
- [x] Panic sends twice (now and after the lookahead window).
- [x] Engine sends quantized changes with timestamps through one scheduler (patterns,
      chords, drones), instead of `clock.schedule(fn)` firing late.
- [x] Visibility handling: hidden ≠ camera lost; HUD warning; scheduler ticks from a worker.
- [x] Don't route MIDI to the browser synth when the DAW is the voice; suspend its context (when "Mute browser sound" is on and the port is open).
- [x] Self-host piano samples; don't block start on them.
- [x] Define the vision worker protocol type now (even if inference stays on the main thread
      for one more iteration), so components never call MediaPipe directly.

## Later

- Vision worker with `ImageBitmap` transfer and one-frame backpressure; then consider
  `MediaStreamTrackProcessor`.
- rVFC frame pump with capture timestamps; latency stats in the HUD.
- MIDI clock line-fit predictor (done on `gig-ready`: `core/clock/tickLine.ts`); loopback jitter benchmark.
- Timing nudge (done on `gig-ready`: Settings, Exact numbers, 60 ms either way). An automatic offset from the synth's `outputLatency` is not built.
- [x] Perf HUD + health dot; LoAF observer; diagnostics export (see §9).
- [x] Landmark fixture recorder + replay tests; Playwright fake-camera e2e; soak test (see §8).
- One Euro filter on knob values.
- Kazoo: AudioWorklet mic tap → worker, decide on cross-origin isolation.
- Desktop: decide Tauri + Rust MIDI core vs Electron after a one-day spike on the Mac
  (camera prompt behavior, `tauri-plugin-midi` timing, App Nap).

## Risk and bug-prevention checklist

- [x] Every note-on has a guaranteed note-off path: release, panic, port change, page unload,
      HMR, pattern stop, clock switch. Covered by a randomized test.
- [ ] Nothing that makes sound depends on `setTimeout`/`setInterval` firing on time; scheduled
      sends carry timestamps.
- [ ] Panic and Stop never wait on the network, the AI, React or the vision worker.
- [ ] The music never stops because of a UI-side condition (hidden page, blur, a React error).
      Add a React error boundary around panels so a render error can't take down the stage.
- [ ] No per-frame React state writes; check with the Profiler's "highlight updates".
- [ ] Every `ImageBitmap`/`VideoFrame` is closed; every worker, stream and listener has a
      teardown; StrictMode stays on in dev.
- [ ] All assets (wasm, model, samples) are local; the app starts with the network off.
- [ ] One time base (`performance.now()` ms); conversions to worker and audio time only at the
      edges.
- [ ] MIDI permission, camera permission and port selection happen in setup, not mid-song.
- [ ] A gig checklist item: Chrome window visible, Logic's MIDI clock running, "Bandmate" port
      found, health dot green.

## Sources

- MediaPipe Hand Landmarker for Web (workers, VIDEO mode): https://ai.google.dev/edge/mediapipe/solutions/vision/hand_landmarker/web_js
- MediaPipe tasks-vision API reference (OffscreenCanvas / WebGL2 for ImageBitmap): https://developers.google.com/edge/api/mediapipe/js/tasks-vision
- Installed bundle `app/node_modules/@mediapipe/tasks-vision/vision_bundle.mjs` (loader fallback from `importScripts` to `import()`, Safari < 17 OffscreenCanvas check)
- requestVideoFrameCallback: https://web.dev/articles/requestvideoframecallback-rvfc, support: https://caniuse.com/mdn-api_htmlvideoelement_requestvideoframecallback
- MediaStreamTrackProcessor: https://developer.mozilla.org/en-US/docs/Web/API/MediaStreamTrackProcessor, https://caniuse.com/mdn-api_mediastreamtrackprocessor, https://bugs.webkit.org/show_bug.cgi?id=241124, https://blog.mozilla.org/webrtc/unbundling-mediastreamtrackprocessor-and-videotrackgenerator/
- A Tale of Two Clocks: https://web.dev/articles/audio-scheduling
- Tone.js Context defaults (worker clock source, lookAhead, latencyHint): https://unpkg.com/tone@15.1.8/Tone/core/context/Context.ts, https://tonejs.github.io/docs/14.7.30/Context
- Audio output latency, getOutputTimestamp: https://web.dev/articles/audio-output-latency, https://developer.mozilla.org/en-US/docs/Web/API/AudioContext/getOutputTimestamp, https://caniuse.com/mdn-api_audiocontext_outputlatency, https://developer.apple.com/forums/thread/696356
- Web MIDI `send()` timestamps: https://developer.mozilla.org/en-US/docs/Web/API/MIDIOutput/send; spec: https://www.w3.org/TR/webmidi/; MIDI in workers discussion: https://lists.w3.org/Archives/Public/public-audio/2019JanMar/0043.html
- Chrome Web MIDI permission prompt: https://developer.chrome.com/blog/web-midi-permission-prompt
- Timer throttling: https://developer.chrome.com/blog/background_tabs, https://developer.chrome.com/blog/timer-throttling-in-chrome-88
- Window occlusion: https://www.chromium.org/developers/design-documents/mac-occlusion/, https://blog.chromium.org/2021/12/chrome-windows-performance-improvements-native-window-occlusion.html
- Long Animation Frames: https://developer.chrome.com/docs/web-platform/long-animation-frames, https://caniuse.com/wf-long-animation-frames
- Page memory measurement: https://web.dev/articles/monitor-total-page-memory-usage
- zustand transient updates and `useShallow`: https://github.com/pmndrs/zustand (README, "Transient updates")
- React `useSyncExternalStore`, StrictMode, Profiler: https://react.dev/reference/react/useSyncExternalStore, https://react.dev/reference/react/StrictMode, https://react.dev/reference/react/Profiler
- Comlink: https://github.com/GoogleChromeLabs/comlink
- Fake camera for tests: https://webrtc.github.io/webrtc-org/testing, https://strich.io/blog/posts/automated-testing-of-barcode-scanning-apps-with-playwright/
- tauri-plugin-midi: https://docs.rs/crate/tauri-plugin-midi/0.2.0/source/README.md, polyfill: https://docs.rs/crate/tauri-plugin-midi/0.2.0/source/src/polyfill.js
- midir: https://github.com/Boddlnagg/midir
- Tauri calling the frontend (events, channels): https://v2.tauri.app/develop/calling-frontend/
- WKWebView camera prompts: https://github.com/tauri-apps/wry/issues/1195, https://developer.apple.com/forums/thread/762124
- WebView2 permission kinds: https://learn.microsoft.com/en-us/dotnet/api/microsoft.web.webview2.core.corewebview2permissionkind
- One Euro filter: https://gery.casiez.net/1euro/
