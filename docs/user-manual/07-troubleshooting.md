# 7. When something goes wrong

[← Manual contents](README.md)

**First rule: Esc (or Panic) stops everything.** Fix things after the song.

Bandmate is built to fail quietly. If it loses the camera or the hand model, it says so in a red box over the video, lets go of a held chord or drone instead of leaving it ringing, and **keeps trying to reconnect on its own**. Beats and chord loops carry on meanwhile. Usually you only need to fix the cause.

![A red box over the video: The camera is blocked for this page](images/13-alert-camera-blocked.png)

## The camera

| What you see | What to do |
|---|---|
| **The camera is blocked for this page** | Click the camera icon in the address bar and choose **Allow**. It reconnects by itself. |
| **No camera found** | Plug one in. It reconnects by itself. |
| **The camera is busy in another app** | Close Zoom, Teams, OBS, Photo Booth… It reconnects by itself. |
| **The camera was disconnected** / **stopped sending pictures** | Check the cable. A beat or loop carries on, and Bandmate reconnects when it's back. |
| **Couldn't load the hand-tracking model** | It retries every 5 seconds. If it keeps failing, restart the app (`npm run dev`). The buttons and keys still make sound meanwhile. |

## Signs

**A sign fires while I'm just drumming.**
1. Record more **Just playing** (Train → Just playing → ● Record more), playing exactly the passage that set it off.
2. If that sign looks a lot like a drumming hand (a loose fist, say), re-teach it as a more distinct shape.
3. Slide **Sign sensitivity** towards strict (Settings → Hand signs), or lengthen **Hold before a sign counts**, or lower **Ignore hands moving faster than** (Settings → Recognition).

**A sign doesn't fire, or fires the wrong one.**
1. Go to Train and hold the sign up: what does the label at the top left of the video say?
2. If it shows the right name but doesn't fire in Play, hold it a bit stiller and longer.
3. If it shows the wrong sign, the two signs look too alike. Re-teach one of them as a clearly different shape.
4. If it shows "?" or nothing, press **● Record more** for that sign, with a bit of tilt and movement, and in the light and position you'll really use. Or add a **synonym** for the way your hand actually comes out while playing.
5. Slide **Sign sensitivity** towards relaxed (Settings → Hand signs) if it's still too fussy.

**It fired once and won't fire again.** That's on purpose: a sign fires once per showing. Take your hand away for a moment and show it again.

**"Hand tracking changed… your old signs need recording again."** A Bandmate update changed how hands are measured. Your signs kept their names and what they play; just record each one again.

## Sound

**No sound at all.**
- Did you press **Start camera + sound**? Browsers won't play sound before you click something.
- Is **Mute browser sound** on in Settings, with no Logic connected?
- Turn the computer's volume up, and check the browser tab isn't muted.

**Logic is silent.** Open the **MIDI out** log. If it's busy, check in Logic that the tracks are armed and on the right channels, and in Bandmate that **Send MIDI to** says IAC Driver Bandmate. Details in [Logic integration](../integrations/logic-integration.md).

**Notes are stuck on.** Press **Esc**. It sends a "stop all notes" to Logic too.

## Kazoo

| Kazoo says | What to do |
|---|---|
| "For that I need the AI: add an OpenRouter key" | It only understood part of it locally. Add a key in Settings, or use one of the simple commands in [chapter 4](04-kazoo.md). |
| "the OpenRouter key was rejected" | Paste the key again; it may have been deleted at openrouter.ai. |
| "the OpenRouter account is out of credit" | Top up at openrouter.ai. |
| "AI request limit for this session reached" | Reload the page. |
| "Microphone is blocked" | Allow the microphone in the address bar. |
| "Speech recognition isn't available in this browser" | Use Chrome or Edge, or type instead. |

## Signs went missing

Signs live in this browser. Clearing browsing data, using a private window, or switching browsers or computers starts you empty. If you used **Save to file**, press **Load file** to bring them back (then **Make Main** in Settings). Make a fresh save before every gig.
