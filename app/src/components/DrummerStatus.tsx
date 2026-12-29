import { useBandmate } from "../bandmate/context";
import type { LiveState } from "../state/live";
import { useAppStore } from "../state/store";
import { useLive } from "./useLive";

/** The meter runs from this many dB up to 0. */
const QUIETEST = -70;
const showLevel = (el: HTMLElement, s: LiveState) => void (el.style.width = `${Math.max(0, Math.min(100, (1 - s.hitLevel / QUIETEST) * 100))}%`);

/** Whether the microphone is listening for hits, how loud it is, and what the sound check found. */
export function DrummerStatus() {
  const bandmate = useBandmate();
  const { listening, message } = useAppStore((s) => s.drummer);
  const wanted = useAppStore((s) => s.settings.hitTriggers || s.settings.followTempo);
  const started = useAppStore((s) => s.phase !== "idle");
  const level = useLive<HTMLDivElement>(showLevel);

  if (listening === "error") return <p className="hint warn" role="alert">{message}</p>;
  if (listening === "off") return wanted && !started ? <p className="hint">Listening starts with “Start camera + sound”.</p> : null;
  return (
    <div className="drummer-status">
      <div className="row">
        <span className="hint" role="status">
          {listening === "starting" ? "Asking for the microphone…" : listening === "checking" ? "Sound check: a few drum taps. Please don't play for a moment." : "Listening for hits"}
        </span>
        <button className="small" disabled={listening !== "on"} title="Do this after changing the volume, or after plugging headphones in or out" onClick={() => void bandmate.drummer.soundCheck()}>Sound check</button>
      </div>
      <div className="meter" aria-hidden><div ref={level} /></div>
      {message && <p className="hint">{message}</p>}
    </div>
  );
}
