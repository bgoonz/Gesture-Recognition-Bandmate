import type { ReactNode } from "react";
import { useBandmate } from "../bandmate/context";
import { REST_ID } from "../core/signs/types";
import { useActiveVocabulary, useAppStore, type FirstRunStep } from "../state/store";
import { ControlField } from "./ControlField";
import { TaughtShape, VerdictWord } from "./SignCheckCard";

/** The first run: one thing at a time, and the first chord before anything that feels like work. */
export function FirstRun({ step }: { step: FirstRunStep }) {
  const bandmate = useBandmate();
  const { training } = bandmate;
  return (
    <div className="first-run-panel">
      {{ welcome: <Welcome />, shape: <Shape />, again: <Again />, playing: <Playing />, ready: <Ready /> }[step]}
      <button className="link" onClick={() => training.endFirstRun("look around")}>Skip this and show me the whole app</button>
    </div>
  );
}

const Step = ({ n, title, children }: { n?: number; title: string; children: ReactNode }) => (
  <>
    {n && <p className="step">Step {n} of 3</p>}
    <h1>{title}</h1>
    {children}
  </>
);

function Welcome() {
  const bandmate = useBandmate();
  return (
    <Step title="Let's teach Bandmate one sign">
      <p>Hold up a hand, and it plays a chord. You choose the shape. It takes about a minute.</p>
      <button className="primary big" autoFocus onClick={() => void bandmate.training.beginFirstRun()}>Start camera and sound</button>
      <p className="hint">The camera picture never leaves this computer.</p>
    </Step>
  );
}

function Shape() {
  const bandmate = useBandmate();
  const phase = useAppStore((s) => s.phase);
  const recording = useAppStore((s) => !!s.recording);
  const status = useAppStore((s) => s.status.text);
  return (
    <Step n={1} title="Hold up any hand shape you like">
      <p>{phase === "running" ? "Keep it still in front of the camera. It starts by itself when it sees your hand." : `${status} If the browser asks, allow the camera.`}</p>
      {phase === "running" && !recording && <button className="primary big" onClick={() => bandmate.training.teachFirstSign()}>Try again</button>}
    </Step>
  );
}

function Again() {
  const bandmate = useBandmate();
  const { training } = bandmate;
  const check = useAppStore((s) => s.signCheck);
  const sign = useActiveVocabulary().signs.find((s) => s.id === check?.signId);
  if (!check || !sign) return <Step n={2} title="Show it again"><button className="primary big" onClick={() => training.teachFirstSign()}>Teach it again</button></Step>;
  const sound = training.soundOf(sign.intent);
  if (check.stage === "heard") {
    return (
      <Step n={2} title={`That's ${sound}!`}>
        <p>Drop your hand and show it again as often as you like.</p>
        <button className="primary big" onClick={() => training.nextFirstRunStep()}>Next</button>
      </Step>
    );
  }
  return (
    <Step n={2} title={check.stage === "drop" ? "Got it. Now drop your hand" : "Now show it again"}>
      <p>{check.stage === "missed" ? "I didn't recognize it yet. Try to match this, the shape you taught." : `That shape is now ${sound}.`}</p>
      {check.stage === "missed" && (
        <>
          <TaughtShape sign={sign} variantId={check.variantId} size={180} />
          <button className="big" onClick={() => training.teachFirstSign()}>Teach it again</button>
        </>
      )}
    </Step>
  );
}

function Playing() {
  const bandmate = useBandmate();
  const recording = useAppStore((s) => !!s.recording);
  const hasInstrument = useAppStore((s) => s.settings.instrument !== "none");
  return (
    <Step n={3} title={`Now show it what ${hasInstrument ? "playing" : "not signing"} looks like`}>
      <p>So it stays quiet when it should. For 30 seconds, {hasInstrument ? "play the way you normally do" : "move your hands the way you normally do"}, without making your sign.</p>
      {!recording && (
        <>
          <ControlField id="instrument" />
          <button className="primary big" onClick={() => bandmate.training.recordPlaying()}>Record 30 seconds</button>
        </>
      )}
    </Step>
  );
}

function Ready() {
  const { training } = useBandmate();
  const verdict = useAppStore((s) => (s.signCheck?.signId === REST_ID ? s.signCheck.verdict : null));
  const clash = verdict?.other ? verdict : null;
  return (
    <Step title={clash ? "Almost there" : "You're ready"}>
      {clash ? (
        <>
          <p><VerdictWord verdict={clash} /></p>
          <p>{clash.advice[0]}</p>
          <button className="primary big" onClick={() => training.teachFirstSign({ replace: true })}>Choose another shape</button>
          <button className="big" onClick={() => training.endFirstRun("play")}>Play anyway</button>
        </>
      ) : (
        <>
          <p>Your sign plays its chord, and it doesn't look like your ordinary movements.</p>
          <button className="primary big" onClick={() => training.endFirstRun("play")}>Play</button>
          <button className="big" onClick={() => training.endFirstRun("teach another")}>Add another sign</button>
        </>
      )}
    </Step>
  );
}
