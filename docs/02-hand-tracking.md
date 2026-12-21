# 02 · Hand tracking options

The job: from a webcam frame, get hand keypoints fast and reliably.

## Options

### MediaPipe Hand Landmarker (Google, Apache-2.0) — **default pick**
- Two-stage pipeline: a palm detector (BlazePalm) finds the hand, then a landmark model
  outputs **21 landmarks with x, y, z** per hand. It tracks frame to frame and only re-runs
  palm detection when tracking is lost.
- Runs on Android, iOS, **Web (JS/WASM, GPU via WebGL)**, Python and C++.
- Speed: Google reports ~17 ms CPU / ~12 ms GPU per frame on a Pixel 6. In a sign-language
  study, MediaPipe Holistic ran ~4.8 FPS vs OpenPose 1.1 and MMPose 1.3 on the same setup,
  and had better keypoint accuracy in that paper. Another study (AirSketch) found OpenPose
  often missed hands where MediaPipe was consistent.
- Modes: `VIDEO` (processes every frame) vs `LIVE_STREAM` (drops frames when busy to stay
  current). For a live bandmate, `LIVE_STREAM`.
- Python gotcha: as of late 2025 sources, MediaPipe wheels support **Python 3.9–3.12, not
  3.13**. The old "legacy solutions" API (`mp.solutions.hands`) is deprecated; use the
  **Tasks API** (`HandLandmarker`, `GestureRecognizer`). Re-check PyPI before starting.
- Weakness: monocular RGB, so z is estimated; less reliable when the palm faces away, with
  heavy occlusion, motion blur or poor light.

### MediaPipe Gesture Recognizer (same family)
- Hand Landmarker + a gesture classifier on top. Ships with 7 canned gestures
  (fist, open palm, pointing up, thumbs up/down, victory, "I love you").
- Can be **retrained with your own gestures** via MediaPipe Model Maker (Python): a
  folder-per-label image dataset (must include a `none` class), a few epochs, exports a
  `.task` bundle usable on web/Python/mobile. See [03](03-teachable-gestures.md).

### OpenPose (CMU)
- Body + hand + face + foot keypoints. Heavy, GPU-oriented, slow on CPU. Non-commercial
  license. Not a good fit for a laptop-beside-the-kit setup.

### MMPose (OpenMMLab, Apache-2.0)
- Research toolbox with many 2D/3D hand models. Flexible and accurate on a GPU, but
  heavier to set up and slower in the one comparison found. Worth it only if MediaPipe
  proves inadequate and there is a GPU.

### YOLO-pose / RTMPose family
- Fast pose models; hand-keypoint variants exist in the community. Not well covered by
  the sources found. Treat as a later alternative, not a starting point.

### TensorFlow.js hand-pose-detection / ml5.js handPose
- Browser wrappers around the MediaPipe hand model. ml5.js is the friendliest for quick
  sketches (p5.js), and has examples that train a classifier on handPose keypoints in the
  browser. Good for prototyping; MediaPipe Tasks for Web is the more direct, current API.

### Dedicated hardware
- **Ultraleap / Leap Motion Controller 2**: IR stereo cameras, very good at close range with
  the palm toward the sensor, loses tracking further out. One 2025 joint-angle study found a
  MediaPipe setup more accurate (10.9° vs 14.7° RMSE); another found MediaPipe slightly less
  accurate at near range. Short range is a problem when the hands are over a drum kit.
- **Depth cameras (Azure Kinect — discontinued, OAK-D, RealSense)**: add true depth and can
  segment the hand from the background. More cost and setup; not needed for an MVP.
- **Meta Quest "fast motion mode"** is a reminder that fast hands need high frame rate and
  short exposure, and degrade in low light. Same physics applies to a webcam.

## Trade-off summary

| Option | Speed on laptop | Setup | Accuracy for still signs | Runs in browser | Cost |
|--------|-----------------|-------|--------------------------|-----------------|------|
| MediaPipe Hand Landmarker | High | Easy | Good | Yes | Free |
| MediaPipe Gesture Recognizer (custom) | High | Medium (training step) | Good | Yes | Free |
| ml5.js handPose | High | Very easy | Good (same model) | Yes | Free |
| OpenPose | Low on CPU | Hard | OK | No | Free, non-commercial |
| MMPose | Medium/Low | Hard | Good with GPU | No | Free |
| Leap Motion 2 | High | Medium | Very good close up | Via SDK only | ~$140 hardware |
| Depth camera | High | Hard | Very good | No | $$ |

**Recommendation:** MediaPipe Hand Landmarker, in whichever language the app is built in.
Revisit only if a real test at the drum kit shows it fails (sticks in hand, lighting).

## Practical tips gathered
- Use a camera that can do 60 fps and a fixed (short) exposure if possible; add light on the
  "sign zone".
- Frame the camera on a sign zone (e.g. raised hand above the hi-hat), not the whole kit, so
  the hand is large in frame.
- Track handedness (MediaPipe returns left/right) so only one hand gives commands.

## Sources
- [MediaPipe Hands paper (arXiv 2006.10214)](https://arxiv.org/pdf/2006.10214)
- [Google blog: On-device real-time hand tracking](https://research.google/blog/on-device-real-time-hand-tracking-with-mediapipe/)
- [Hand Landmarker guide](https://developers.google.com/edge/mediapipe/solutions/vision/hand_landmarker/index)
- [Gesture Recognizer guide](https://developers.google.com/edge/mediapipe/solutions/vision/gesture_recognizer)
- [Sign-language embedding study comparing MediaPipe/OpenPose/MMPose (arXiv 2306.17558)](https://arxiv.org/pdf/2306.17558)
- [AirSketch (arXiv 2407.08906)](https://arxiv.org/pdf/2407.08906)
- [MediaPipe Python 3.13 wheel issue](https://github.com/google-ai-edge/mediapipe/issues/5708), [CMU course note on 3.12](https://courses.ideate.cmu.edu/16-375/f2025/text/python/MediaPipe.html), [PyPI mediapipe](https://pypi.org/project/mediapipe)
- [Leap Motion vs MediaPipe, Sensors 2025](https://mdpi.com/1424-8220/25/4/1079), [Frontiers in VR 2023](https://www.frontiersin.org/articles/10.3389/frvir.2023.1169313/pdf)
- [TouchDesigner forum: Leap or MediaPipe?](https://forum.derivative.ca/t/leam-motion-controller-or-mediapipe/971646)
- [Meta Quest fast motion mode](https://developers.meta.com/horizon/documentation/unity/fast-motion-mode/)
- [ml5.js "Speak with your hands" tutorial](https://p5js.org/tutorials/speak-with-your-hands/)
