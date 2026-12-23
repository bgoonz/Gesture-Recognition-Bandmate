import { useState, type ReactNode } from "react";
import { useBandmate } from "../bandmate/context";
import { AI_MODELS } from "../core/ai/tools";
import type { Quantize } from "../core/clock/clock";
import { KNOBS } from "../core/intents/intents";
import type { ChordSigns } from "../core/settings";
import { getAiKey } from "../services/openrouter";
import { localSpeechSupported, speechSupported } from "../services/speech";
import { useAppStore } from "../state/store";
import { KeptParts } from "./KeptParts";
import { VocabularySettings } from "./VocabularySettings";

const Opt = ({ label, children }: { label: string; children: ReactNode }) => (
  <div className="opt">
    <span>{label}</span>
    <span>{children}</span>
  </div>
);

export function SettingsDrawer() {
  const open = useAppStore((s) => s.settingsOpen);
  if (!open) return null;
  return <Drawer />;
}

function Drawer() {
  const bandmate = useBandmate();
  const s = useAppStore((st) => st.settings);
  const midi = useAppStore((st) => st.midi);
  const hasKey = useAppStore((st) => st.hasAiKey);
  const [key, setKey] = useState(getAiKey());
  const set = bandmate.updateSettings.bind(bandmate);
  const knobOptions = [<option key={-1} value={-1}>nothing</option>, ...KNOBS.map((k, i) => <option key={k} value={i}>{k}</option>)];

  return (
    <aside id="settings" aria-label="Settings">
      <div className="row">
        <h2>Settings</h2>
        <button onClick={() => useAppStore.setState({ settingsOpen: false })}>Close</button>
      </div>

      <h3>Vocabularies</h3>
      <VocabularySettings />

      <h3>Hand signs</h3>
      <Opt label="Sign sensitivity">
        <>
          <span className="hint">strict</span>{" "}
          <input type="range" min={50} max={160} step={5} value={Math.round(100 / s.strict)} onChange={(e) => set({ strict: 100 / Number(e.target.value) })} aria-label="Sign sensitivity" />{" "}
          <span className="hint">relaxed</span> <span className="kbd">{Math.round(100 / s.strict)}%</span>
        </>
      </Opt>
      <p className="hint">If signs are missed, or only work when made just like in training, slide towards relaxed. If they fire while you're just playing, slide towards strict. 100% is the default.</p>

      <h3>Sound and timing</h3>
      <Opt label="7th chords"><input type="checkbox" checked={s.sevenths} onChange={(e) => set({ sevenths: e.target.checked })} /></Opt>
      <Opt label="Chord changes land">
        <select value={s.quant} onChange={(e) => set({ quant: e.target.value as Quantize })}>
          <option value="none">right away</option>
          <option value="beat">on the next beat</option>
          <option value="bar">on the next bar</option>
        </select>
      </Opt>
      <Opt label="App's own tempo (BPM)"><input type="number" min={40} max={220} value={s.bpm} onChange={(e) => set({ bpm: Number(e.target.value) })} /></Opt>
      <Opt label="Metronome click"><input type="checkbox" checked={s.metro} onChange={(e) => set({ metro: e.target.checked })} /></Opt>
      <h3>AI bandmate (Kazoo)</h3>
      <Opt label={'Listen for "Kazoo"'}><input type="checkbox" checked={s.kazoo && s.micAsked} onChange={(e) => bandmate.answerMic(e.target.checked)} /></Opt>
      <p className="hint">
        {speechSupported()
          ? 'While this is on, say "Kazoo, …" and then what you want, e.g. "Kazoo, bring in the congas". Only what follows the name is acted on. It uses the browser\'s speech recognition, which streams the microphone audio to Google (Chrome) or Microsoft (Edge) while it listens, unless "on this computer" is on under Advanced. Any setting here can also be changed by asking Kazoo.'
          : "This browser has no speech recognition, so Kazoo can't listen. Use Chrome or Edge."}
      </p>
      <Opt label="OpenRouter API key">
        <input type="password" placeholder="sk-or-…" autoComplete="off" style={{ width: 200 }} value={key} onChange={(e) => setKey(e.target.value)} onBlur={() => key !== getAiKey() && bandmate.setAiKey(key)} />
      </Opt>
      <p className="hint">{hasKey ? "A key is saved in this browser." : "No key yet: simple commands still work."}</p>
      <p className="hint">Simple commands (stop, louder, chord four, bring in the shaker, tempo 100…) work without a key and never leave this computer. Anything else is sent as text to OpenRouter. The key is stored only in this browser. At most one AI request every 2 seconds and 300 per session; set a spending limit on the key at openrouter.ai as well.</p>

      <h3>Parts you kept</h3>
      <KeptParts />

      <details className="advanced">
        <summary>Advanced</summary>
        <p className="hint">The defaults work. You can also tell Kazoo what's wrong ("it keeps firing by accident") and let it change these; that needs the OpenRouter key.</p>
        <h3>Chord loops</h3>
        <Opt label="A chord sign during a loop">
          <select value={s.chordSigns} onChange={(e) => bandmate.setChordSigns(e.target.value as ChordSigns)}>
            <option value="take over">takes over (the loop ends)</option>
            <option value="add">joins the end of the loop</option>
            <option value="swap">replaces the chord playing now</option>
          </select>
        </Opt>
        <h3>Knobs (while holding a chord sign)</h3>
        <Opt label="Raising / lowering controls"><select value={s.heightKnob} onChange={(e) => set({ heightKnob: Number(e.target.value) })}>{knobOptions}</select></Opt>
        <Opt label="Tilting controls"><select value={s.tiltKnob} onChange={(e) => set({ tiltKnob: Number(e.target.value) })}>{knobOptions}</select></Opt>
        <Opt label="Knob sensitivity"><input type="range" min={0.5} max={2} step={0.1} value={s.knobGain} onChange={(e) => set({ knobGain: Number(e.target.value) })} /></Opt>
        <p className="hint">Knobs are sent on MIDI channel 16 (CC 20 Intensity, 21 Brightness, 22 Space, 23 Movement). They latch when you let go, and move relative to where your hand comes back, so they never jump.</p>

        <h3>Recognition</h3>
        <Opt label="Hold before a sign counts"><><input type="number" min={0} max={1500} step={25} value={s.dwell} onChange={(e) => set({ dwell: Number(e.target.value) })} /> ms</></Opt>
        <Opt label="Ignore hands moving faster than"><><input type="number" min={0.5} max={20} step={0.5} value={s.motion} onChange={(e) => set({ motion: Number(e.target.value) })} /> palms/s</></Opt>
        <p className="hint">Drumming hands move fast, signing hands pause, so fast frames are ignored.</p>

        <h3>MIDI and Logic Pro</h3>
        {!midi.supported && <p className="hint" style={{ color: "var(--bad)" }}>This browser has no Web MIDI. Use Chrome or Edge.</p>}
        <Opt label="Send MIDI to">
          <select value={s.midiOut} onChange={(e) => set({ midiOut: e.target.value })}>
            <option value="">nothing (browser sound only)</option>
            {s.midiOut && !midi.outputs.some((p) => p.name === s.midiOut) && <option value={s.midiOut}>{s.midiOut} (not connected)</option>}
            {midi.outputs.map((p) => <option key={p.id} value={p.name}>{p.name}</option>)}
          </select>
        </Opt>
        <Opt label="Follow the DAW's clock from">
          <select value={s.clockIn} onChange={(e) => set({ clockIn: e.target.value })}>
            <option value="auto">auto (a port named "Bandmate Clock")</option>
            <option value="">nothing (app's own clock)</option>
            {midi.inputs.map((p) => <option key={p.id} value={p.name}>{p.name}</option>)}
          </select>
        </Opt>
        <p className="hint">
          {midi.clockName ? `Clock input: ${midi.clockName}. ${midi.following ? `Following Logic at ${midi.bpm} BPM.` : "Logic isn't playing, so the app uses its own clock (tap tempo with T)."}` : "No clock input: the app uses its own clock (tap tempo with T)."}
        </p>
        <p className="hint">On the Mac: send to the <b>Bandmate</b> IAC bus, and have Logic send MIDI clock to the <b>Bandmate Clock</b> bus. Setup: docs/logic-integration.md.</p>
        <Opt label="Mute browser sound"><input type="checkbox" checked={s.mute} onChange={(e) => set({ mute: e.target.checked })} /></Opt>
        <p className="hint">Mute the browser sound when Logic is making the sound. If the MIDI port disappears, the browser sound comes back on by itself.</p>
        <h3>Kazoo</h3>
        {localSpeechSupported() && (
          <Opt label="Recognize speech on this computer"><input type="checkbox" checked={s.localSpeech} onChange={(e) => void bandmate.setLocalSpeech(e.target.checked)} /></Opt>
        )}
        {localSpeechSupported() && <p className="hint">No audio leaves the computer, and it works offline. Downloads the language once (about 60 MB). New in Chrome: if "Kazoo, stop" feels slower, turn it off.</p>}
        <Opt label="Model">
          <select value={s.aiModel} onChange={(e) => set({ aiModel: e.target.value })}>
            {AI_MODELS.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
          </select>
        </Opt>
      </details>
      <p className="hint">
        Bandmate is open source under the GNU AGPL, version 3 or later: <a href="https://github.com/bgoonz/Gesture-Recognition-Bandmate" target="_blank" rel="noreferrer">source code</a>. Kazoo's patterns run on <a href="https://strudel.cc" target="_blank" rel="noreferrer">Strudel</a>.
      </p>
    </aside>
  );
}
