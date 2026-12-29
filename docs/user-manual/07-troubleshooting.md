# 7. When something goes wrong

[← Manual contents](README.md)

**First rule: Esc (or Panic) stops everything.** Fix things after the song.

Bandmate is built to fail quietly. If it loses the camera or the hand model, it says so in a red box over the video, lets go of a held chord or drone instead of leaving it ringing, and **keeps trying to reconnect on its own**. Beats and loops carry on meanwhile. Usually you only need to fix the cause.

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

**The quick fix.** ⚙ Settings → **Fix a problem** has two buttons: **Signs fire while I play** and **My signs get missed**. Each press takes one small step, says what it changed, and can be undone. You can also tell Kazoo "signs fire while I drum" or "my signs get missed". If that isn't enough, read on.

**A sign fires while I'm just drumming.**
1. Record more **Just playing** (Train → Just playing → ● Record more), playing exactly the passage that set it off.
2. If that sign looks a lot like a drumming hand (a loose fist, say), re-teach it as a more distinct shape.
3. Slide **Signs fire** towards strict (Settings → Everyday), or lengthen **Hold before a sign counts**, or lower **Ignore hands moving faster than** (Settings → Exact numbers).
4. For a sign that moves, open it in Train and read the line under it. It says if your playing would set it off.

**A sign doesn't fire, or fires the wrong one.**
1. Go to Train and hold the sign up: what does the label at the top left of the video say?
2. If it shows the right name but doesn't fire in Play, hold it a bit stiller and longer.
3. If it shows the wrong sign, the two signs look too alike. Re-teach one of them as a clearly different shape.
4. If it shows "?" or nothing, press **● Record more** for that sign, with a bit of tilt and movement, and in the light and position you'll really use. Or add a **synonym** for the way your hand actually comes out while playing.
5. Slide **Signs fire** towards relaxed (Settings → Everyday) if it's still too fussy.

**My other hand is ignored.** That's on purpose: only the hand closest to the camera counts. Hold the signing hand a bit nearer to the camera than the other one, or turn on **Use both hands for signs** if you want two-handed signs.

**A two-handed sign stopped working.** **Use both hands for signs** is probably off (Settings → Everyday).

**A modifier does nothing.** Open its sign in Train and read the line under the modifier. "Not recorded yet" means it still needs recording. If it goes off when you just drop your hand, record more and do the last step (leaving the sign) properly.

**A sign says "This doesn't fit what the sign does now".** You changed what the sign plays, so its modifier needs another choice under **Does**.

**It fired once and won't fire again.** That's on purpose: a sign fires once per showing. Take your hand away for a moment and show it again.

**"Hand tracking changed… your old signs need recording again."** A Bandmate update changed how hands are measured. Your signs kept their names and what they play; just record each one again.

## Sound

**No sound at all.**
- Did you press **Start camera + sound**? Browsers won't play sound before you click something.
- Does ⚙ Settings → **Sound comes from** say **This computer**? If neither choice is lit, a line under it explains what is set; pick one of the two.
- Did you pause with the Stop sign? Show it again.
- Turn the computer's volume up, and check the browser tab isn't muted.

**Logic is silent.** Open the **MIDI out** log. If it's busy, check in Logic that the tracks are armed and on the right channels, and in Bandmate that **Sound comes from** is on **Logic**. Details in [Logic integration](../integrations/logic-integration.md).

**Everything plays twice.** Bandmate and Logic are both making sound. Choose **Logic** again under **Sound comes from**.

**Swing does nothing.** Swing works in 4/4, 3/4 and 5/4 only, and on rhythms, not on held chords.

**Notes are stuck on.** Press **Esc**. It sends a "stop all notes" to Logic too.

## Kazoo

| Kazoo says | What to do |
|---|---|
| "I can't do that. Did you mean …?" | It didn't recognize the request. Say the suggestion, or use one of the simple commands in [chapter 4](04-kazoo.md). For your own wording, add an OpenRouter key in Settings. |
| "a new part is written by the AI, which needs an OpenRouter key" | Add a key, or ask for a plain beat ("a drum beat with kick and snare"), which needs none. |
| "I only heard …" | The sentence broke off. Nothing was changed; say it again. |
| "That took too long to write" | Ask again, or for something simpler. |
| It says something is only done in Train | Say "go to Train" first. |
| "the OpenRouter key was rejected" | Paste the key again; it may have been deleted at openrouter.ai. |
| "the OpenRouter account is out of credit" | Top up at openrouter.ai. |
| "AI request limit for this session reached" | Reload the page. |
| "Microphone is blocked" | Allow the microphone in the address bar. |
| "This browser has no speech recognition" (in Settings) | Use Chrome or Edge, or type to it in Train under **Ask Kazoo**. |

## Signs went missing

Signs live in this browser. Clearing browsing data, using a private window, or switching browsers or computers starts you empty. If you used **Save to file**, press **Load file** to bring them back (then **Make Main** under Train → **Manage sets**). Make a fresh save before every gig.
