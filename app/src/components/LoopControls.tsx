import { useCallback } from "react";
import { useBandmate } from "../bandmate/context";
import type { LiveState } from "../state/live";
import { useAppStore } from "../state/store";
import { useLive } from "./useLive";

/** The loop on the video: a block for each bar, with the one that plays now lit. */
export function LoopMeter() {
  const bandmate = useBandmate();
  useAppStore((s) => s.now); // republished whenever the loop starts, changes or stops
  const [first, ...more] = bandmate.loops.layers;
  if (!first) return null;
  return (
    <div className="loop-meter" role="img" aria-label={bandmate.loops.describe()}>
      <span>⟳{more.length > 0 && ` ${more.length + 1}`}</span>
      {Array.from({ length: first.bars }, (_, bar) => <LoopBar key={bar} bar={bar} />)}
    </div>
  );
}

function LoopBar({ bar }: { bar: number }) {
  const ref = useLive<HTMLElement>(useCallback((el, s: LiveState) => void el.classList.toggle("on", s.loopBar === bar), [bar]));
  return <i ref={ref} />;
}

export function LoopButtons() {
  const bandmate = useBandmate();
  useAppStore((s) => s.now);
  const looping = bandmate.loops.layers.length > 0;
  return (
    <div className="pads" style={{ marginTop: 6 }}>
      <button onClick={() => bandmate.runIntent({ type: "LOOP_THAT" }, "button")} title="Repeat the chords you just played, or add them to the loop">⟳ Loop that</button>
      <button disabled={!looping} onClick={() => bandmate.runIntent({ type: "LOOP_LESS" }, "button")}>Take off last layer</button>
      <button disabled={!looping && !bandmate.layers.isMuted("loop")} onClick={() => bandmate.runIntent({ type: "LAYER_TOGGLE", layer: "loop" }, "button")}>{looping ? "Mute loop" : "Bring loop back"}</button>
    </div>
  );
}
