import { useCallback, useEffect, useRef, useState } from "react";
import { useBandmate } from "../bandmate/context";
import { HAND_KNOBS } from "../core/intents/intents";
import type { LiveState } from "../state/live";
import { speechSupported } from "../services/speech";
import { useAppStore } from "../state/store";
import { SignCheckCard } from "./SignCheckCard";
import { useLive } from "./useLive";

// What the live store (per-frame values) does to the DOM, without React re-rendering.
const showProgress = (el: HTMLElement, s: LiveState) => {
  el.style.width = `${Math.round(s.progress * 100)}%`;
  el.classList.toggle("full", s.full);
};
const showDetail = (el: HTMLElement, s: LiveState) => void (el.textContent = s.detail);
const showRecordingProgress = (el: HTMLElement, s: LiveState) => void (el.style.width = `${Math.round(s.recordingProgress * 100)}%`);
const showRecordingCount = (el: HTMLElement, s: LiveState) => void (el.textContent = s.recordingCount);

const showCountdown = (el: HTMLElement, s: LiveState) => void (el.textContent = s.recordingCountdown ? String(s.recordingCountdown) : "");

/** The camera view with everything the performer needs to see at a glance. */
export function Stage() {
  const bandmate = useBandmate();
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const mode = useAppStore((s) => s.mode);
  const phase = useAppStore((s) => s.phase);
  const recording = useAppStore((s) => s.recording);
  const firstRun = useAppStore((s) => s.firstRun);

  useEffect(() => {
    bandmate.attachView(videoRef.current, canvasRef.current);
    return () => bandmate.attachView(null, null);
  }, [bandmate]);

  const cls = ["stage", mode === "train" && "train", recording?.capturing && "recording"].filter(Boolean).join(" ");
  return (
    <div className={cls}>
      <video ref={videoRef} playsInline muted />
      <canvas ref={canvasRef} className="overlay" />
      {phase !== "running" && !firstRun && (
        <div className="placeholder">
          <div>
            Press <b>Start camera + sound</b> and allow the camera.
            <br />
            <br />
            Then <b>① Train</b> your hand signs, and switch to <b>② Play</b>.
          </div>
        </div>
      )}
      <Check />
      {!firstRun && (
        <>
          <SignBadge />
          <NowPanel />
          <Beats />
          <KazooBadge />
          <MicQuestion />
          <SignCheckCard />
        </>
      )}
      <Alert />
      <Caption />
      {recording && <RecordingGuide />}
    </div>
  );
}

function SignBadge() {
  const sign = useAppStore((s) => s.hud.sign);
  const detail = useLive<HTMLDivElement>(showDetail);
  const progress = useLive<HTMLDivElement>(showProgress);
  return (
    <div className="badge">
      <div className="sign">{sign}</div>
      <div className="maps" ref={detail} />
      <div className="bar">
        <div ref={progress} />
      </div>
    </div>
  );
}

function Check() {
  const fireCount = useAppStore((s) => s.fireCount);
  const [show, setShow] = useState(false);
  useEffect(() => {
    if (!fireCount) return;
    setShow(true);
    const t = setTimeout(() => setShow(false), 650);
    return () => clearTimeout(t);
  }, [fireCount]);
  return <div className={`check${show ? " show" : ""}`}>✓</div>;
}

function NowPanel() {
  const now = useAppStore((s) => s.now);
  const live = useAppStore((s) => s.knobLive);
  const { heightKnob, tiltKnob } = useAppStore((s) => s.settings);
  return (
    <div className="now">
      <div className="chord">{now.chord}</div>
      <div className="sub">{now.sub}</div>
      <div className="next">{now.next}</div>
      <div className="knobs">
        {HAND_KNOBS.map((name, k) =>
          k === heightKnob || k === tiltKnob ? (
            <div key={name} className={`k${live ? " live" : ""}`}>
              <span>{name}{k === heightKnob ? " ↕" : " ↻"}</span>
              <KnobMeter k={k} />
            </div>
          ) : null,
        )}
      </div>
    </div>
  );
}

function KnobMeter({ k }: { k: number }) {
  const fill = useLive<HTMLDivElement>(useCallback((el, s) => void (el.style.width = `${Math.round((s.knobs[k] / 127) * 100)}%`), [k]));
  return <div className="meter"><div ref={fill} /></div>;
}

function Beats() {
  return (
    <div className="beats">
      {[0, 1, 2, 3].map((i) => <BeatLight key={i} i={i} />)}
    </div>
  );
}

function BeatLight({ i }: { i: number }) {
  const light = useLive<HTMLSpanElement>(useCallback((el, s) => void el.classList.toggle("on", s.beat === i), [i]));
  return <span ref={light} className={i === 0 ? "one" : undefined} />;
}

function Alert() {
  const alert = useAppStore((s) => s.alert);
  if (!alert) return null;
  return (
    <div className="alert show" role="alert">
      {alert.text}
      {alert.sub && <small>{alert.sub}</small>}
    </div>
  );
}

/** Asked once, the first time the camera runs: the microphone is a separate choice. */
function MicQuestion() {
  const bandmate = useBandmate();
  const ask = useAppStore((s) => s.phase !== "idle" && !s.settings.micAsked);
  if (!ask || !speechSupported()) return null;
  return (
    <div className="mic-question" role="dialog" aria-label="Talk to Kazoo?">
      <b>Want to talk to Kazoo?</b>
      <span>While it listens, your browser sends what the microphone hears to Google (Chrome) or Microsoft (Edge) to turn it into text.</span>
      <span>
        <button className="primary" onClick={() => bandmate.answerMic(true)}>Yes, listen</button>{" "}
        <button onClick={() => bandmate.answerMic(false)}>Not now</button>
      </span>
    </div>
  );
}

/** Kazoo's ears, on the video: waiting for its name, heard it, working on it, or can't hear. */
function KazooBadge() {
  const voice = useAppStore((s) => s.voice);
  const words = useAppStore((s) => s.voiceText);
  const kazooOn = useAppStore((s) => s.settings.kazoo && s.settings.micAsked);
  if (voice === "off") {
    if (!kazooOn) return null;
    return <div className="kazoo-badge off" role="status">Kazoo starts listening when you press Start</div>;
  }
  const title = {
    listening: "Say “Kazoo”",
    awake: "Kazoo is listening…",
    thinking: "Kazoo heard you",
    error: "Kazoo can't hear",
  }[voice];
  return (
    <div className={`kazoo-badge ${voice}`} role="status" aria-live="polite">
      <span className="mic" aria-hidden>🎤</span>
      <span className="title">{title}</span>
      {words && <span className="words">{voice === "error" ? words : `“${words}”`}</span>}
    </div>
  );
}

function Caption() {
  const caption = useAppStore((s) => s.caption);
  if (!caption) return null;
  return (
    <div className="caption show">
      {caption.you && <span className="you">{caption.you}</span>}
      {caption.text}
    </div>
  );
}

const WAITING = { hand: "Show me your hand", still: "Hold it still", paused: "I can't see your hand" } as const;

function RecordingGuide() {
  const bandmate = useBandmate();
  const r = useAppStore((s) => s.recording)!;
  const progress = useLive<HTMLDivElement>(showRecordingProgress);
  const count = useLive<HTMLSpanElement>(showRecordingCount);
  const countdown = useLive<HTMLDivElement>(showCountdown);
  return (
    <div className={`guide show${r.capturing ? " capture" : ""}${r.waiting ? " waiting" : ""}`}>
      <div className="countdown" ref={countdown} aria-hidden />
      <div className="step">{r.step}</div>
      <div className="title">{r.title}</div>
      {r.waiting && <div className="wait" role="status">{WAITING[r.waiting]}</div>}
      <div className="sub">{r.sub}</div>
      <div className="bar"><div ref={progress} /></div>
      <div className="row">
        <span className="count" ref={count} />
        <span>
          {r.canSkip && <button className="small" onClick={() => bandmate.skipRecordingStep()}>Skip this step (S)</button>}{" "}
          <button className="small" onClick={() => bandmate.cancelRecording()}>Cancel (Esc)</button>
        </span>
      </div>
    </div>
  );
}
