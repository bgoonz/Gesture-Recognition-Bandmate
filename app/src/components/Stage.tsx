import { useEffect, useRef, useState } from "react";
import { useBandmate } from "../bandmate/context";
import { KNOBS } from "../core/intents/intents";
import { useAppStore } from "../state/store";

/** The camera view with everything the performer needs to see at a glance. */
export function Stage() {
  const bandmate = useBandmate();
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const mode = useAppStore((s) => s.mode);
  const phase = useAppStore((s) => s.phase);
  const recording = useAppStore((s) => s.recording);

  useEffect(() => {
    bandmate.attachView(videoRef.current, canvasRef.current);
    return () => bandmate.attachView(null, null);
  }, [bandmate]);

  const cls = ["stage", mode === "train" && "train", recording?.capturing && "recording"].filter(Boolean).join(" ");
  return (
    <div className={cls}>
      <video ref={videoRef} playsInline muted />
      <canvas ref={canvasRef} className="overlay" />
      {phase !== "running" && (
        <div className="placeholder">
          <div>
            Press <b>Start camera + sound</b> and allow the camera.
            <br />
            <br />
            Then <b>① Train</b> your hand signs, and switch to <b>② Play</b>.
          </div>
        </div>
      )}
      <SignBadge />
      <Check />
      <NowPanel />
      <Beats />
      <Alert />
      <Caption />
      {recording && <RecordingGuide />}
    </div>
  );
}

function SignBadge() {
  const hud = useAppStore((s) => s.hud);
  return (
    <div className="badge">
      <div className="sign">{hud.sign}</div>
      <div className="maps">{hud.detail}</div>
      <div className="bar">
        <div className={hud.full ? "full" : ""} style={{ width: `${Math.round(hud.progress * 100)}%` }} />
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
  const knobs = useAppStore((s) => s.knobs);
  const live = useAppStore((s) => s.knobLive);
  const { heightKnob, tiltKnob } = useAppStore((s) => s.settings);
  return (
    <div className="now">
      <div className="chord">{now.chord}</div>
      <div className="sub">{now.sub}</div>
      <div className="next">{now.next}</div>
      <div className="knobs">
        {KNOBS.map((name, k) =>
          k === heightKnob || k === tiltKnob ? (
            <div key={name} className={`k${live ? " live" : ""}`}>
              <span>{name}{k === heightKnob ? " ↕" : " ↻"}</span>
              <div className="meter"><div style={{ width: `${Math.round((knobs[k] / 127) * 100)}%` }} /></div>
            </div>
          ) : null,
        )}
      </div>
    </div>
  );
}

function Beats() {
  const beat = useAppStore((s) => s.beat);
  return (
    <div className="beats">
      {[0, 1, 2, 3].map((i) => <span key={i} className={[i === beat && "on", i === 0 && "one"].filter(Boolean).join(" ")} />)}
    </div>
  );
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

function RecordingGuide() {
  const bandmate = useBandmate();
  const r = useAppStore((s) => s.recording)!;
  return (
    <div className={`guide show${r.capturing ? " capture" : ""}`}>
      <div className="step">{r.step}</div>
      <div className="title">{r.title}</div>
      <div className="sub">{r.sub}</div>
      <div className="bar"><div style={{ width: `${Math.round(r.progress * 100)}%` }} /></div>
      <div className="row">
        <span className="count">{r.count}</span>
        <span>
          {r.canSkip && <button className="small" onClick={() => bandmate.skipRecordingStep()}>Skip this step (S)</button>}{" "}
          <button className="small" onClick={() => bandmate.cancelRecording()}>Cancel (Esc)</button>
        </span>
      </div>
    </div>
  );
}
