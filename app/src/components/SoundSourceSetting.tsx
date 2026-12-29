import { useBandmate } from "../bandmate/context";
import { control } from "../core/controls/catalogue";
import type { ChoiceControl } from "../core/controls/types";
import { describeCustom, soundSource } from "../core/midi/soundSource";
import { installed } from "../services/platform";
import { useAppStore } from "../state/store";

const SOURCE = control("sound_source") as ChoiceControl;

/** "Sound comes from": This computer or Logic. Sets the MIDI output, clock and muting together. */
export function SoundSourceSetting() {
  const bandmate = useBandmate();
  const s = useAppStore((st) => st.settings);
  const midi = useAppStore((st) => st.midi);
  const problem = useAppStore((st) => st.soundProblem);
  const source = soundSource(s);

  return (
    <>
      <div className="opt">
        <span id="sound-source">{SOURCE.label}</span>
        <span className="choice" role="group" aria-labelledby="sound-source">
          {SOURCE.options.map((o) => <button key={o.value} aria-pressed={source === o.value} onClick={() => bandmate.controls.set(SOURCE.id, o.value)}>{o.label}</button>)}
        </span>
      </div>
      {source === "logic" && (
        <p className="hint">
          {midi.ready && !midi.connected
            ? `“${s.midiOut}” isn't connected, so this computer plays until it's back.`
            : `Notes go to “${s.midiOut}”. Bandmate follows Logic's tempo while Logic plays.`}
        </p>
      )}
      {source === "custom" && <p className="hint">{describeCustom(s)}</p>}
      {problem?.kind === "choose" && (
        <div className="opt">
          <span>Which one goes to Logic?</span>
          <select aria-label="Which one goes to Logic?" value="" onChange={(e) => void bandmate.soundFromLogic(e.target.value)}>
            <option value="" disabled>choose…</option>
            {problem.names.map((n) => <option key={n}>{n}</option>)}
          </select>
        </div>
      )}
      {problem?.kind === "none" && (
        <p className="hint warn" role="alert">
          No connection to Logic found, so nothing was changed. On the Mac, open Audio MIDI Setup, turn on the IAC Driver and name a bus “Bandmate”. Then press Logic again.
        </p>
      )}
      {problem?.kind === "blocked" && (
        <p className="hint warn" role="alert">
          {installed
            ? "Bandmate can't use MIDI on this computer, so nothing was changed. Close Bandmate, open it again, then press Logic again."
            : "This browser won't let Bandmate use MIDI, so nothing was changed. Use Chrome or Edge, allow MIDI for this page, then reload it."}
        </p>
      )}
    </>
  );
}
