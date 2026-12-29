import type { LightState } from "../../core/music/partLights";
import type { LiveState } from "../../state/live";
import { useAppStore } from "../../state/store";
import { useLive } from "../useLive";

/** In words as well, so that nothing depends on color or movement alone. */
const STATE_WORDS: Record<LightState, string> = { off: "off", coming: "next bar", on: "on", leaving: "stopping" };

/** Flips on every beat, which starts the flash of the waiting parts again. */
const flashOnBeat = (el: HTMLElement, s: LiveState) => {
  const beat = String(s.beat);
  if (el.dataset.beat === beat) return;
  el.dataset.beat = beat;
  el.dataset.flash = el.dataset.flash === "a" ? "b" : "a";
};

/** Which parts are on, each always in the same place. */
export function PartLights() {
  const lights = useAppStore((s) => s.now.lights);
  const row = useLive<HTMLUListElement>(flashOnBeat);
  return (
    <ul className="part-lights" aria-label="Parts" ref={row}>
      {lights.map((l) => (
        <li key={l.id} className={l.state}>
          <b>{l.label}</b>
          <span>{STATE_WORDS[l.state]}</span>
        </li>
      ))}
    </ul>
  );
}
