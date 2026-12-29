import { useBandmate } from "../bandmate/context";
import { describeSwitch, SWITCH_ROLES, type SwitchRole } from "../core/midi/switches";
import { useAppStore } from "../state/store";

const LABEL: Record<SwitchRole, string> = { panic: "Switch that stops everything", talk: "Switch to talk to Kazoo" };

/** A foot switch, pad or pedal key for panic and for push-to-talk: each is chosen by pressing it. */
export function SwitchSettings() {
  const { footSwitches } = useBandmate();
  const switches = useAppStore((s) => s.settings.switches);
  const learning = useAppStore((s) => s.learningSwitch);
  return (
    <>
      {SWITCH_ROLES.map((role) => {
        const chosen = switches[role];
        return (
          <div key={role} className="opt" role="group" aria-label={LABEL[role]}>
            <span>{LABEL[role]}</span>
            <span>
              {learning === role ? (
                <><b role="status">Press it now…</b><button onClick={() => footSwitches.cancel()}>Cancel</button></>
              ) : (
                <>
                  {chosen && <span className="hint">{describeSwitch(chosen)}</span>}
                  <button onClick={() => void footSwitches.learn(role)}>{chosen ? "Change" : "Choose"}</button>
                  {chosen && <button onClick={() => footSwitches.forget(role)}>Remove</button>}
                </>
              )}
            </span>
          </div>
        );
      })}
      <p className="hint">A MIDI foot switch or pad, a pedal that types a key, or any key on this keyboard. Hold the second one while you talk: no “Kazoo” needed. MIDI switches work while Logic is in front; keys only while this window is.</p>
    </>
  );
}
