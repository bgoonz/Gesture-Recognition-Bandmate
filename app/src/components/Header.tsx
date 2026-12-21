import { useBandmate } from "../bandmate/context";
import { TONICS, type Mode as KeyMode } from "../core/music/theory";
import { useActiveVocabulary, useAppStore } from "../state/store";

export function Header() {
  const bandmate = useBandmate();
  const mode = useAppStore((s) => s.mode);
  const phase = useAppStore((s) => s.phase);
  const settings = useAppStore((s) => s.settings);
  const listening = useAppStore((s) => s.listening);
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
      <button className="tempo" title="Tap tempo (key: T). When the DAW sends its clock and plays, its tempo wins." onClick={() => bandmate.tap()}>
        {midi.following ? `♩ ${midi.bpm} · DAW` : `♩ ${settings.bpm} · tap`}
      </button>
      {!isMain && <span className="kbd" title="Switch vocabularies in Settings">Vocabulary: {vocab.name}</span>}
      <span className="grow" />
      <button className={listening ? "listening" : ""} title="Talk to Kazoo, the AI bandmate (key: V)" onClick={() => bandmate.toggleTalk()}>
        {listening ? "🎤 Listening…" : "🎤 Talk"}
      </button>
      <button className="danger" title="Esc: stop every note" onClick={() => bandmate.panic()}>Panic</button>
      <button onClick={() => useAppStore.setState({ settingsOpen: true })}>⚙ Settings</button>
    </header>
  );
}
