import { useState } from "react";
import { useBandmate } from "../bandmate/context";
import { control, CONTROLS } from "../core/controls/catalogue";
import type { Control } from "../core/controls/types";
import type { Hearing } from "../core/settings";
import { valueText } from "../core/controls/wording";
import { shownFix } from "../core/signs/tuning";
import { getAiKey } from "../services/openrouter";
import { installed, platform, SPEECH_SERVICE } from "../services/platform";
import { useAppStore } from "../state/store";
import { AccountSettings } from "./AccountSettings";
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
      <AccountSettings />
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

const HEARS_WITH: Record<Hearing, string> = {
  browser: `While Kazoo listens, ${installed ? "Bandmate" : "the browser"} sends the microphone's sound to ${SPEECH_SERVICE[platform]}.`,
  "browser here": "No audio leaves this computer, and it works offline. The language is downloaded once (about 60 MB). Only newer browsers can do this.",
  own: "No audio leaves this computer, and it works offline, in any browser. It is downloaded once (about 65 MB). New: it may miss its name more often than the browser does.",
};

function KazooSetup() {
  const bandmate = useBandmate();
  const { hearing, mic } = useAppStore((s) => s.settings);
  const mics = useAppStore((s) => s.mics);
  const toCome = useAppStore((s) => s.hearingToCome);
  const hasKey = useAppStore((s) => s.hasAiKey);
  const [key, setKey] = useState(getAiKey());
  const throughAccount = useAppStore((s) => s.hasAiKey && !!s.account?.name) && !key.trim();
  return (
    <>
      <Opt label="Kazoo's AI key (OpenRouter)">
        <input type="password" placeholder="sk-or-…" autoComplete="off" style={{ width: 180 }} value={key} onChange={(e) => setKey(e.target.value)} onBlur={() => key !== getAiKey() && bandmate.setAiKey(key)} />
      </Opt>
      <p className="hint">
        {throughAccount
          ? "Not needed while you are signed in: Kazoo understands your own wording through your account. That text goes to OpenRouter by way of Bandmate's server, which doesn't keep it."
          : `${hasKey ? `A key is saved, only in this ${installed ? "app" : "browser"}.` : "Optional: “louder” or “bring in the congas” work without it."} With a key, Kazoo also understands your own wording: that text is sent to OpenRouter, at most 300 times per session. Set a spending limit there too.`}
      </p>
      <ControlField id="hearing" />
      {toCome && <p className="hint" role="status">Getting “{valueText(control("hearing"), toCome)}” ready. Kazoo keeps hearing the old way until then.</p>}
      <p className="hint">{HEARS_WITH[hearing]} The Kazoo button at the top turns listening on and off.</p>
      <ControlField id="microphone"><Choices all={mics.map((m) => ({ value: m.id, name: m.name }))} chosen={mic} missing="the one you chose" /></ControlField>
      {!mics.length && <p className="hint">Your microphones show here once Kazoo has listened.</p>}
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
      <ControlField id="midi_output"><Choices all={midi.outputs.map(port)} chosen={s.midiOut} /></ControlField>
      <ControlField id="clock_input"><Choices all={midi.inputs.map(port)} chosen={s.clockIn === "auto" ? "" : s.clockIn} /></ControlField>
      <ControlField id="mute_browser_sound" />
      <p className="hint">
        {midi.clockName ? `Clock input: ${midi.clockName}. ${midi.following ? `Following Logic at ${midi.bpm} BPM.` : "Logic isn't playing, so the app uses its own tempo."}` : "No clock input: the app uses its own tempo."}
      </p>
      <p className="hint">Knobs are sent on MIDI channel 16: CC 20 Intensity, 21 Brightness, 22 Space, 23 Movement. Setting up Logic: docs/integrations/logic-integration.md.</p>
    </details>
  );
}

const port = ({ name }: { name: string }) => ({ value: name, name });

/** What is connected, and the chosen one even while it is unplugged. `missing`: what to call that one. */
function Choices({ all, chosen, missing = chosen }: { all: { value: string; name: string }[]; chosen: string; missing?: string }) {
  return (
    <>
      {chosen && !all.some((x) => x.value === chosen) && <option value={chosen}>{missing} (not connected)</option>}
      {all.map((x) => <option key={x.value} value={x.value}>{x.name}</option>)}
    </>
  );
}
