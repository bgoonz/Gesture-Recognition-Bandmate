import { useBandmate } from "../bandmate/context";
import { METERS, type Meter } from "../core/music/meter";
import { TONICS, type Mode as KeyMode } from "../core/music/theory";
import { useActiveVocabulary, useAppStore } from "../state/store";

const VOICE_LABEL = {
  off: (on: boolean) => (on ? "Kazoo: starts with Start" : "Kazoo: off"),
  listening: () => "Kazoo: listening",
  awake: () => "Kazoo: yes?",
  thinking: () => "Kazoo: on it",
  error: () => "Kazoo: mic blocked",
} as const;

export function Header() {
  const bandmate = useBandmate();
  const mode = useAppStore((s) => s.mode);
  const phase = useAppStore((s) => s.phase);
  const settings = useAppStore((s) => s.settings);
  const voice = useAppStore((s) => s.voice);
  const kazooOn = useAppStore((s) => s.settings.kazoo && s.settings.micAsked);
  const midi = useAppStore((s) => s.midi);
  const isMain = useAppStore((s) => s.activeId === s.library.mainId);
  const vocab = useActiveVocabulary();

  return (
    <header>
      <h1>Bandmate</h1>
      <div className="modes">
        <button className={`train${mode === "train" ? " on" : ""}`} onClick={() => bandmate.setMode("train")}>① Train</button>
        <button className={mode === "play" ? "on" : ""} onClick={() => bandmate.setMode("play")}>② Play</button>
      </div>
      <button className="primary" disabled={phase !== "idle"} onClick={() => void bandmate.start()}>
        {phase === "idle" ? "Start camera + sound" : phase === "starting" ? "Starting…" : "Running"}
      </button>
      <label>
        Key
        <select value={settings.tonic} onChange={(e) => bandmate.updateSettings({ tonic: e.target.value })}>
          {TONICS.map((t) => <option key={t}>{t}</option>)}
        </select>
        <select value={settings.mode} onChange={(e) => bandmate.updateSettings({ mode: e.target.value as KeyMode })}>
          <option>major</option>
          <option>minor</option>
        </select>
      </label>
      <select className="meter" title="Time signature of the rhythms (changes on the next bar)" aria-label="Time signature" value={settings.meter} onChange={(e) => bandmate.updateSettings({ meter: e.target.value as Meter })}>
        {METERS.map((m) => <option key={m}>{m}</option>)}
      </select>
      <button
        className={`timing${settings.quant === "none" ? " instant" : ""}`}
        title="When a sign's change happens: right away, or in time on the next bar. Rhythms come in on the next 16th, in step with the bar. Chord loops always wait for the bar."
        onClick={() => bandmate.updateSettings({ quant: settings.quant === "none" ? "bar" : "none" })}
      >
        {settings.quant === "none" ? "⚡ Right away" : settings.quant === "beat" ? "⏱ Next beat" : "⏱ Next bar"}
      </button>
      <button className="tempo" title="Tap tempo (key: T). When the DAW sends its clock and plays, its tempo wins." onClick={() => bandmate.tap()}>
        {midi.following ? `♩ ${midi.bpm} · DAW` : `♩ ${settings.bpm} · tap`}
      </button>
      {!isMain && <span className="kbd" title="Switch vocabularies in Settings">Vocabulary: {vocab.name}</span>}
      <span className="grow" />
      <button
        className={`kazoo ${voice}`}
        title={'Say "Kazoo, …" and what you want. Click (or V) to turn listening on or off.'}
        aria-label={`Kazoo listening: ${VOICE_LABEL[voice](kazooOn)}`}
        onClick={() => bandmate.toggleListening()}
      >
        <span className="dot" /> {VOICE_LABEL[voice](kazooOn)}
      </button>
      <button className="danger" title="Stop every note (Esc, when Settings is closed)" onClick={() => bandmate.panic()}>Panic</button>
      <button onClick={() => useAppStore.setState({ settingsOpen: true })}>⚙ Settings</button>
    </header>
  );
}
