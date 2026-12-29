import type { CSSProperties } from "react";
import { useBandmate } from "../../bandmate/context";
import { sampleCount, REST_ID } from "../../core/signs/types";
import { NO_CHORD, useActiveVocabulary, useAppStore } from "../../state/store";
import { BeatRow } from "../BeatRow";
import { Caption } from "../KazooOverlays";
import { KnobMeters } from "../KnobMeters";
import { LoopMeter } from "../LoopControls";

/** The chord as large as fits, what comes next, and what the last sign did. */
export function NowPlaying() {
  const now = useAppStore((s) => s.now);
  const steering = useAppStore((s) => s.knobLive);
  const phase = useAppStore((s) => s.phase);
  const stuck = useAppStore((s) => s.problems.some((p) => p.level === "serious"));
  const silent = now.chord === NO_CHORD;
  // With a problem on screen the banner says what to do, and the keys still play.
  const starting = phase === "starting" && silent && !stuck;
  return (
    <section className="now-playing" aria-label="Now playing">
      {phase === "idle" ? <StartButton /> : starting ? <Starting /> : (
        <>
          <div className={`chord${silent ? " silent" : ""}`} style={{ "--letters": Math.max(2, now.chord.length) } as CSSProperties}>{now.chord}</div>
          <div className="up-next">{now.upNext && <><span>next</span> {now.upNext}</>}</div>
        </>
      )}
      <Message />
      {phase !== "idle" && <BeatRow />}
      <LoopMeter />
      {steering && <KnobMeters />}
    </section>
  );
}

function StartButton() {
  const bandmate = useBandmate();
  const taught = useActiveVocabulary().signs.some((s) => s.id !== REST_ID && sampleCount(s) > 0);
  return (
    <div className="start">
      <button className="primary" onClick={() => void bandmate.start()}>Start camera + sound</button>
      {!taught && <p>No signs yet. Teach the first one in <b>① Train</b>.</p>}
    </div>
  );
}

function Starting() {
  const status = useAppStore((s) => s.status.text);
  return <p className="starting" role="status">{status}</p>;
}

/**
 * What happened, whichever came last: what a sign did, or what Kazoo said. Kept in the page
 * while empty, so the chord never moves and screen readers hear changes.
 */
function Message() {
  const outcome = useAppStore((s) => s.outcome);
  const caption = useAppStore((s) => s.caption);
  return (
    <div className="message" role="status">
      {outcome && outcome.id > (caption?.id ?? 0) ? (
        <div key={outcome.id} className="outcome">
          <span className="tick" aria-hidden>✓</span> {outcome.text}
          {outcome.detail && <small>{outcome.detail}</small>}
        </div>
      ) : <Caption />}
    </div>
  );
}
