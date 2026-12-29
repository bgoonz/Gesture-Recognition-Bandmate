import { useCallback } from "react";
import { PULSES } from "../core/music/meter";
import { useAppStore } from "../state/store";
import { useLive } from "./useLive";

/** One light for each beat you would tap in the time signature being played: 3 in 3/4, 2 in 6/8. */
export function BeatRow() {
  const meter = useAppStore((s) => s.now.meter);
  return (
    <div className="beats" aria-hidden>
      {PULSES[meter].map((_, i) => <BeatLight key={i} i={i} />)}
    </div>
  );
}

function BeatLight({ i }: { i: number }) {
  const light = useLive<HTMLSpanElement>(useCallback((el, s) => void el.classList.toggle("on", s.beat === i), [i]));
  return <span ref={light} className={i === 0 ? "one" : undefined} />;
}
