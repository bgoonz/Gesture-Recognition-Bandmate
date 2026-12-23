import { useState, type ReactNode } from "react";
import { useBandmate } from "../bandmate/context";
import { AI_MODELS } from "../core/ai/tools";
import { KNOBS } from "../core/intents/intents";
import type { ChordSigns } from "../core/settings";
import { INSTRUMENT_WORDS, INSTRUMENTS, type Instrument } from "../core/signs/instruments";
import { SENSITIVITY, shownFix, toSensitivity, toStrict } from "../core/signs/tuning";
import { getAiKey } from "../services/openrouter";
import { localSpeechSupported, speechSupported } from "../services/speech";
import { useAppStore } from "../state/store";
import { SoundSourceSetting } from "./SoundSourceSetting";

const Opt = ({ label, children }: { label: string; children: ReactNode }) => (
  <label className="opt">
    <span>{label}</span>
    <span>{children}</span>
  </label>
);

export function SettingsDrawer() {
  const open = useAppStore((s) => s.settingsOpen);
  if (!open) return null;
  return (
    <aside id="settings" aria-label="Settings">
      <div className="row">
        <h2>Settings</h2>
        <button onClick={() => useAppStore.setState({ settingsOpen: false })}>Close</button>
      </div>
      <Everyday />
      <h3>Set up once</h3>
      <InstrumentSetting />
      <SoundSourceSetting />
      <KazooSetup />
      <h3>Fix a problem</h3>
      <FixAProblem />
      <ExactNumbers />
      <p className="hint">
        Bandmate is open source under the GNU AGPL, version 3 or later: <a href="https://github.com/bgoonz/Gesture-Recognition-Bandmate" target="_blank" rel="noreferrer">source code</a>. Kazoo's patterns run on <a href="https://strudel.cc" target="_blank" rel="noreferrer">Strudel</a>.
      </p>
    </aside>
  );
}

function Everyday() {
  const bandmate = useBandmate();
  const s = useAppStore((st) => st.settings);
  const set = bandmate.updateSettings.bind(bandmate);
  const sensitivity = toSensitivity(s.strict);
  const knobOptions = [<option key={-1} value={-1}>nothing</option>, ...KNOBS.map((k, i) => <option key={k} value={i}>{k}</option>)];
  return (
    <>
      <h3>Everyday</h3>
      <Opt label="Signs fire">
        <span className="hint">strict</span>{" "}
        <input type="range" {...SENSITIVITY} value={sensitivity} onChange={(e) => set({ strict: toStrict(Number(e.target.value)) })} aria-label="Signs fire" aria-valuetext={`${sensitivity}%, from strict to relaxed`} />{" "}
        <span className="hint">relaxed</span> <span className="kbd">{sensitivity}%</span>
      </Opt>
      <Opt label="Use both hands for signs"><input type="checkbox" checked={s.bothHands} onChange={(e) => set({ bothHands: e.target.checked })} /></Opt>
      <p className="hint">{s.bothHands ? "Keep both hands in view while you record a two-handed sign." : "Only the hand closest to the camera counts. The other one is ignored."}</p>
      <Opt label="7th chords"><input type="checkbox" checked={s.sevenths} onChange={(e) => set({ sevenths: e.target.checked })} /></Opt>
      <Opt label="Metronome"><input type="checkbox" checked={s.metro} onChange={(e) => set({ metro: e.target.checked })} /></Opt>
      <Opt label="Raising my hand controls"><select value={s.heightKnob} onChange={(e) => set({ heightKnob: Number(e.target.value) })}>{knobOptions}</select></Opt>
      <Opt label="Tilting my hand controls"><select value={s.tiltKnob} onChange={(e) => set({ tiltKnob: Number(e.target.value) })}>{knobOptions}</select></Opt>
      <p className="hint">Raising and tilting work while you hold a chord sign.</p>
    </>
  );
}

function InstrumentSetting() {
  const bandmate = useBandmate();
  const instrument = useAppStore((s) => s.settings.instrument);
  const { inHand } = INSTRUMENT_WORDS[instrument];
  return (
    <>
      <Opt label="I play">
        <select value={instrument} onChange={(e) => bandmate.updateSettings({ instrument: e.target.value as Instrument })}>
          {INSTRUMENTS.map((i) => <option key={i} value={i}>{INSTRUMENT_WORDS[i].label}</option>)}
        </select>
      </Opt>
      <p className="hint">{inHand ? `Training also asks for each sign ${inHand}.` : "Training skips the steps that need an instrument."} Signs you've already taught keep working.</p>
    </>
  );
}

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
      {localSpeechSupported() && (
        <Opt label="Recognize speech on this computer"><input type="checkbox" checked={localSpeech} onChange={(e) => void bandmate.setLocalSpeech(e.target.checked)} /></Opt>
      )}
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
  const bandmate = useBandmate();
  const s = useAppStore((st) => st.settings);
  const midi = useAppStore((st) => st.midi);
  const set = bandmate.updateSettings.bind(bandmate);
  return (
    <details className="advanced">
      <summary>Exact numbers</summary>
      <p className="hint">Kazoo can change everything under Everyday, your instrument, and all of these except the AI model, the MIDI output and the clock. “Seventh chords on” and “metronome off” work without the AI key; most others need it.</p>
      <Opt label="Hold before a sign counts"><input type="number" min={0} max={1500} step={25} value={s.dwell} onChange={(e) => set({ dwell: Number(e.target.value) })} /> ms</Opt>
      <Opt label="Ignore hands moving faster than"><input type="number" min={0.5} max={20} step={0.5} value={s.motion} onChange={(e) => set({ motion: Number(e.target.value) })} /> palms/s</Opt>
      <Opt label="Knob sensitivity"><input type="range" min={0.5} max={2} step={0.1} value={s.knobGain} onChange={(e) => set({ knobGain: Number(e.target.value) })} /> <span className="kbd">{s.knobGain}</span></Opt>
      <Opt label="A chord sign during a loop">
        <select value={s.chordSigns} onChange={(e) => bandmate.setChordSigns(e.target.value as ChordSigns)}>
          <option value="take over">takes over (the loop ends)</option>
          <option value="add">joins the end of the loop</option>
          <option value="swap">replaces the chord playing now</option>
        </select>
      </Opt>
      <Opt label="AI model">
        <select value={s.aiModel} onChange={(e) => set({ aiModel: e.target.value })}>
          {AI_MODELS.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
        </select>
      </Opt>

      <h3>Sound, one by one</h3>
      <p className="hint">“Sound comes from” sets these three together.</p>
      <Opt label="Send MIDI to">
        <select value={s.midiOut} onChange={(e) => set({ midiOut: e.target.value })}>
          <option value="">nothing</option>
          {s.midiOut && !midi.outputs.some((p) => p.name === s.midiOut) && <option value={s.midiOut}>{s.midiOut} (not connected)</option>}
          {midi.outputs.map((p) => <option key={p.id} value={p.name}>{p.name}</option>)}
        </select>
      </Opt>
      <Opt label="Follow the clock from">
        <select value={s.clockIn} onChange={(e) => set({ clockIn: e.target.value })}>
          <option value="auto">auto (“Bandmate Clock”)</option>
          <option value="">nothing (own clock)</option>
          {s.clockIn && s.clockIn !== "auto" && !midi.inputs.some((p) => p.name === s.clockIn) && <option value={s.clockIn}>{s.clockIn} (not connected)</option>}
          {midi.inputs.map((p) => <option key={p.id} value={p.name}>{p.name}</option>)}
        </select>
      </Opt>
      <Opt label="Mute browser sound"><input type="checkbox" checked={s.mute} onChange={(e) => set({ mute: e.target.checked })} /></Opt>
      <p className="hint">
        {midi.clockName ? `Clock input: ${midi.clockName}. ${midi.following ? `Following Logic at ${midi.bpm} BPM.` : "Logic isn't playing, so the app uses its own tempo."}` : "No clock input: the app uses its own tempo."}
      </p>
      <p className="hint">Knobs are sent on MIDI channel 16: CC 20 Intensity, 21 Brightness, 22 Space, 23 Movement. Setting up Logic: docs/integrations/logic-integration.md.</p>
    </details>
  );
}
