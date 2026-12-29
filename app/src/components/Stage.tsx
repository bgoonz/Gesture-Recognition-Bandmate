import { useEffect, useRef, useState } from "react";
import { useBandmate } from "../bandmate/context";
import type { LiveState } from "../state/live";
import { useAppStore } from "../state/store";
import { BeatRow } from "./BeatRow";
import { HealthLight } from "./HealthLight";
import { Caption, KazooBadge, MicQuestion } from "./KazooOverlays";
import { KnobMeters } from "./KnobMeters";
import { LoopMeter } from "./LoopControls";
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

/**
 * The camera view. In Train everything is drawn on it; `small` is the picture in Play, which
 * only shows whether the player is in frame. Stays mounted across the switch: it holds the camera.
 */
export function Stage({ small }: { small: boolean }) {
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

  const cls = ["stage", small && "small", mode === "train" && "train", recording?.capturing && "recording"].filter(Boolean).join(" ");
  return (
    <div className={cls}>
      <video ref={videoRef} playsInline muted />
      <canvas ref={canvasRef} className="overlay" />
      {small ? (
        <>
          {phase !== "running" && <div className="placeholder">Camera off</div>}
          <HoldBar />
        </>
      ) : (
        <>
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
              <BeatRow />
              <LoopMeter />
              <HealthLight />
              <KazooBadge />
              <MicQuestion />
              <SignCheckCard />
            </>
          )}
          <Alert />
          <Caption />
          {recording && <RecordingGuide />}
        </>
      )}
    </div>
  );
}

/** Fills while a sign is held, and turns green once it counts. */
function HoldBar() {
  const progress = useLive<HTMLDivElement>(showProgress);
  return <div className="bar"><div ref={progress} /></div>;
}

function SignBadge() {
  const sign = useAppStore((s) => s.hud.sign);
  const detail = useLive<HTMLDivElement>(showDetail);
  return (
    <div className="badge">
      <div className="sign">{sign}</div>
      <div className="maps" ref={detail} />
      <HoldBar />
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
  return (
    <div className="now">
      <div className="chord">{now.chord}</div>
      <div className="sub">{now.sub}</div>
      <div className="next">{now.next}</div>
      <KnobMeters />
    </div>
  );
}

/** Only what stops the hands from being seen: the video is what it's about. */
function Alert() {
  const problem = useAppStore((s) => s.problems.find((p) => p.id === "camera" || p.id === "tracking"));
  if (!problem) return null;
  return (
    <div className="alert show" role="alert">
      {problem.text}
      {problem.fix && <small>{problem.fix}</small>}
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
