# 03 · "Teach it a symbol": trainable gesture recognition

The requirement: a mode where he shows the camera a sign, names it, and assigns it a
meaning. Then the sign works live. And it should stay extensible.

## Key idea: train on landmarks, not images

Classifying raw images needs lots of data and a GPU. Classifying the **21 hand landmarks**
from MediaPipe needs very little data and trains in milliseconds, because the hard part
(finding the hand and its joints) is already done.

Feature recipe used by most projects:
1. Take the 21 (x, y, z) points.
2. Make them relative to the wrist (subtract landmark 0).
3. Scale-normalize (divide by hand size, e.g. wrist → middle-finger knuckle distance).
4. Optionally mirror left hands to right so one model covers both.
5. Optionally add derived features: finger curl angles, fingertip-to-palm distances.

That gives a ~42–63 number vector per frame. Recording a sign for 2–3 seconds at 30 fps
gives 60–90 samples with natural variation for free.

## Options

### A. Rule-based (finger counting / fingerpose)
- Count extended fingers from joint angles, or describe each finger's curl + direction
  (the **fingerpose** JS library does exactly this; thresholds ~8–8.5 of 10 recommended).
- Pros: zero training, transparent, perfect for "1–5 fingers = I–V chord".
- Cons: not "teachable" by showing; every new sign is code. Similar signs are hard to separate.
- Use: as a built-in starter set, and as a fallback.

### B. k-nearest neighbours on landmarks — **recommended for teach mode**
- Store every recorded sample with its label; classify a live frame by its nearest stored
  samples. Used by GRLib (open-source Python, MediaPipe + k-NN, supports user-defined static
  and dynamic gestures, beat MediaPipe's own recognizer on three datasets including HaGRID
  in its paper).
- Pros: "training" is just appending samples, so it's instant and works mid-rehearsal;
  easy to delete or re-record one sign; distance gives a natural confidence score
  (far from everything = "unknown"); tiny storage (a JSON file).
- Cons: needs a good "none" class or a distance threshold to reject random hand shapes;
  can get slow with tens of thousands of samples (not a concern here).

### C. Small neural net (MLP) on landmarks
- The well-known kinivi/Kazuhito Takahashi repo (`hand-gesture-recognition-mediapipe`,
  Apache-2.0) does this: log keypoints to CSV with a hotkey, train a small Keras MLP in a
  notebook, export TFLite. ml5.js `neuralNetwork` does the same in the browser.
- Pros: better at separating similar signs; fast inference.
- Cons: needs a retrain step (seconds in-browser, but still a step); less transparent.
- Use: upgrade path once there are 15+ signs or k-NN confusions.

### D. MediaPipe Model Maker custom Gesture Recognizer
- Official route: image folders per label (+ mandatory `none`), train in Python (defaults
  ~10 epochs, lr 0.001), export one `.task` file that bundles hand detection + canned +
  custom gestures. Google's paper on it reports good accuracy from ~50 images per gesture
  using a 128-d hand embedding.
- Pros: polished, portable model file, runs everywhere MediaPipe runs.
- Cons: offline Python training step, not "show it and it learns" live. API has shifted
  between versions (`HParams` vs `GestureRecognizerOptions`), pin the version.
- Use: a "graduate this sign set to a production model" step later, not the MVP.

### E. Interactive ML tools (Wekinator, ml5, Teachable Machine)
- **Wekinator** (Rebecca Fiebrink) pioneered exactly this workflow for music: record
  examples paired with outputs, train, play, fix, repeat, all over OSC. It's the canonical
  reference for the UX of "teach the instrument". Could even be used directly: send
  landmarks over OSC to Wekinator, get class out. Java desktop app, old but still cited.
- **Teachable Machine** trains on whole images (or body pose), not hand landmarks, so it's
  more sensitive to background and lighting. Useful as a UX reference only.

### F. Moving gestures (later)
- For signs that are motions (a wave, a circle, a count-in tap), classify a short
  *sequence* of landmarks:
  - **DTW template matching**: one or a few recorded examples per gesture, no training,
    a good fit for "teach by showing". Classic and simple.
  - **Point-history classifier** (kinivi repo) or **LSTM/GRU** on landmark sequences: more
    accurate with more data.
  - Few-shot / meta-learning research exists (one-demonstration customization papers) but
    is heavier than needed.
- Recommendation: static signs first; add DTW for motion signs as a later feature.

## Making it robust live

- **"None / drumming" class:** record normal drumming as its own label so ordinary playing
  maps to "no command".
- **Unknown rejection:** if the nearest neighbour distance is above a threshold, output
  "unknown".
- **Smoothing:** majority vote over the last ~5–10 frames.
- **Dwell / hold-to-confirm:** the sign must be stable for e.g. 250 ms before it fires;
  then a cool-down so it doesn't re-fire while still held.
- **Arming (optional):** a dedicated sign that opens a short command window.
- **Feedback:** a visible on-screen label and/or a soft audio click when a sign is
  recognized, so he knows it took.
- **Per-user, per-room data:** keep the sample set as a file; re-record quickly at a new
  venue.

## Teach-mode UX sketch

1. Press "New sign" (or a key/foot pedal). Name it ("two").
2. Countdown, then record 3 s while he holds the sign and moves it around a little.
3. Repeat 2–3 times from slightly different angles / with and without a stick.
4. Pick what it does from a list (Set chord → II; Drone on/off; Stop; Start rhythm A...).
5. "Test" view shows live predictions and confidence; one-click "add more samples".

## Sources
- [MediaPipe Model Maker gesture customization](https://ai.google.dev/mediapipe/solutions/customization/gesture_recognizer)
- [On-device Real-time Custom Hand Gesture Recognition (arXiv 2309.10858)](https://arxiv.org/html/2309.10858v1)
- [GRLib paper (arXiv 2310.14919)](https://www.arxiv.org/abs/2310.14919) and [repo](https://github.com/mikhail-vlasenko/grlib)
- [kinivi/hand-gesture-recognition-mediapipe](https://github.com/kinivi/hand-gesture-recognition-mediapipe)
- [fingerpose](https://www.github.com/andypotato/fingerpose), [fingerpose-gestures](https://github.com/mAminP/fingerpose-gestures)
- [ml5.js handPose training examples](https://editor.p5js.org/ml5/sketches/U-aljtx7x)
- [Wekinator thesis (Fiebrink 2010)](https://www.cs.princeton.edu/techreports/2010/891.pdf), [NIME 2011 paper](https://zenodo.org/records/1178151/files/nime2011_453.pdf), [Rhodes et al. 2020 on classifying performance gestures](https://www.ncbi.nlm.nih.gov/pmc/articles/PMC7762429/)
- [Vision-based gesture customization from a single demonstration (arXiv 2402.08420)](https://arxiv.org/html/2402.08420v2)
- [Few-shot dynamic gesture learning (arXiv 2212.08363)](https://ar5iv.labs.arxiv.org/html/2212.08363)
- [LSTM on hand landmarks](https://core.ac.uk/outputs/673935634)
