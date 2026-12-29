import { useCallback } from "react";
import { HAND_KNOBS } from "../core/intents/intents";
import { useAppStore } from "../state/store";
import { useLive } from "./useLive";

/** The knobs that raising and tilting the hand turn. */
export function KnobMeters() {
  const live = useAppStore((s) => s.knobLive);
  const { heightKnob, tiltKnob } = useAppStore((s) => s.settings);
  return (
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
  );
}

function KnobMeter({ k }: { k: number }) {
  const fill = useLive<HTMLDivElement>(useCallback((el, s) => void (el.style.width = `${Math.round((s.knobs[k] / 127) * 100)}%`), [k]));
  return <div className="meter"><div ref={fill} /></div>;
}
