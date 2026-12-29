import { useState } from "react";
import { useBandmate } from "../bandmate/context";
import { CONTROLS } from "../core/controls/catalogue";
import type { Control } from "../core/controls/types";
import { shownFix } from "../core/signs/tuning";
import { getAiKey } from "../services/openrouter";
import { localSpeechSupported, speechSupported } from "../services/speech";
import { useAppStore } from "../state/store";
import { ControlField, Opt } from "./ControlField";
import { DrummerStatus } from "./DrummerStatus";
import { Rehearsals } from "./Rehearsals";
import { SignTest } from "./SignTest";
import { SoundSourceSetting } from "./SoundSourceSetting";
import { SwitchSettings } from "./SwitchSettings";

export function SettingsDrawer() {
  const open = useAppStore((s) => s.settingsOpen);
  if (!open) return null;
  return (
    <aside id="settings" aria-label="Settings">
      <div className="row">
        <h2>Settings</h2>
        <button onClick={() => useAppStore.setState({ settingsOpen: false })}>Close</button>
      </div>
      <h3>Everyday</h3>
      <Section name="everyday" />
      <h3>Your drums</h3>
      <Section name="your drums" />
      <DrummerStatus />
      <h3>Set up once</h3>
      <ControlField id="instrument" />
      <ControlField id="recording_prompts" />
      <SoundSourceSetting />
      <ControlField id="recorded_instruments" />
      <SwitchSettings />
      <KazooSetup />
      <h3>Fix a problem</h3>
      <FixAProblem />
      <Section name="fix a problem" />
      <ExactNumbers />
      <Rehearsals />
      <SignTest />
      <p className="hint">
        Bandmate is open source under the GNU AGPL, version 3 or later: <a href="https://github.com/bgoonz/Gesture-Recognition-Bandmate" target="_blank" rel="noreferrer">source code</a>. Kazoo's patterns run on <a href="https://strudel.cc" target="_blank" rel="noreferrer">Strudel</a>. The recorded instruments are free recordings by Lars Muldjord, Karoryfer Samples, Jeff Learman and others: <a href={`${import.meta.env.BASE_URL}sounds/band/LICENSES.md`} target="_blank" rel="noreferrer">credits</a>.
      </p>
    </aside>
  );
}

/** The settings of one section, in the order of the control list. */
const Section = ({ name }: { name: Control["section"] }) => CONTROLS.filter((c) => c.section === name).map((c) => <ControlField key={c.id} id={c.id} />);

function KazooSetup() {
  const bandmate = useBandmate();
  const localSpeech = useAppStore((s) => s.settings.localSpeech);
  const hasKey = useAppStore((s) => s.hasAiKey);
  const [key, setKey] = useState(getAiKey());
  return (
    <>
      <Opt label="Kazoo's AI key (OpenRouter)">
        <input type="password" placeholder="sk-or-…" autoComplete="off" style={{ width: 180 }} value={key} onChange={(e) => setKey(e.target.value)} onBlur={() => key !== getAiKey() && bandmate.setAiKey(key)} />
      </Opt>
      <p className="hint">
        {hasKey ? "A key is saved, only in this browser." : "Optional: “louder” or “bring in the congas” work without it."} With a key, Kazoo also understands your own wording: that text is sent to OpenRouter, at most 300 times per session. Set a spending limit there too.
      </p>
      {localSpeechSupported() && <ControlField id="local_speech" />}
      <p className="hint">
        {!speechSupported()
          ? "This browser has no speech recognition, so Kazoo can't listen. Use Chrome or Edge."
          : localSpeech
            ? "No audio leaves this computer, and it works offline. If “Kazoo, stop” feels slow, turn this off."
            : `While Kazoo listens, the browser sends the microphone's sound to Google (Chrome) or Microsoft (Edge).${localSpeechSupported() ? " Turn this on to keep it here; it downloads the language once (about 60 MB)." : ""} The Kazoo button at the top turns listening on and off.`}
      </p>
    </>
  );
}

function FixAProblem() {
  const bandmate = useBandmate();
  const fix = useAppStore((s) => shownFix(s.signFix, s.settings));
  return (
    <>
      <div className="fixes">
        <button onClick={() => bandmate.fixSigns("fires while drumming")}>Signs fire while I play</button>
        <button onClick={() => bandmate.fixSigns("gets missed")}>My signs get missed</button>
      </div>
      {fix && (
        <p className="fix-result" role="status">
          <span>{fix.text}</span>
          {fix.undo.length > 0 && <button className="small" onClick={() => bandmate.undoSignFix()}>Undo</button>}
        </p>
      )}
    </>
  );
}

function ExactNumbers() {
  const s = useAppStore((st) => st.settings);
  const midi = useAppStore((st) => st.midi);
  return (
    <details className="advanced">
      <summary>Exact numbers</summary>
      <p className="hint">Kazoo can change everything under Everyday, your instrument and these numbers, but not “Sound, one by one”. None of that needs the AI key: say “hold time 300”, “metronome off” or “what can you do?”.</p>
      <Section name="exact numbers" />

      <h3>Sound, one by one</h3>
      <p className="hint">“Sound comes from” sets these three together.</p>
      <ControlField id="midi_output"><Ports names={midi.outputs.map((p) => p.name)} chosen={s.midiOut} /></ControlField>
      <ControlField id="clock_input"><Ports names={midi.inputs.map((p) => p.name)} chosen={s.clockIn === "auto" ? "" : s.clockIn} /></ControlField>
      <ControlField id="mute_browser_sound" />
      <p className="hint">
        {midi.clockName ? `Clock input: ${midi.clockName}. ${midi.following ? `Following Logic at ${midi.bpm} BPM.` : "Logic isn't playing, so the app uses its own tempo."}` : "No clock input: the app uses its own tempo."}
      </p>
      <p className="hint">Knobs are sent on MIDI channel 16: CC 20 Intensity, 21 Brightness, 22 Space, 23 Movement. Setting up Logic: docs/integrations/logic-integration.md.</p>
    </details>
  );
}

/** The connected ports, and the chosen one even while it is unplugged. */
function Ports({ names, chosen }: { names: string[]; chosen: string }) {
  return (
    <>
      {chosen && !names.includes(chosen) && <option value={chosen}>{chosen} (not connected)</option>}
      {names.map((n) => <option key={n} value={n}>{n}</option>)}
    </>
  );
}
