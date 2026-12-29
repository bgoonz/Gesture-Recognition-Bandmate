import { useBandmate } from "../bandmate/context";
import { control } from "../core/controls/catalogue";
import { METERS } from "../core/music/meter";
import { TONICS } from "../core/music/theory";
import { useActiveVocabulary, useAppStore } from "../state/store";
import { TempoField } from "./TempoField";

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
  const update = useAppStore((s) => s.offline.update);
  const soundcheck = useAppStore((s) => !!s.soundcheck);
  const kazooOn = useAppStore((s) => s.settings.kazoo && s.settings.micAsked);
  const isMain = useAppStore((s) => s.activeId === s.library.mainId);
  const vocab = useActiveVocabulary();

  return (
    <header>
      <h1>Bandmate</h1>
      <div className="modes">
        <button className={`train${mode === "train" && !soundcheck ? " on" : ""}`} onClick={() => bandmate.setMode("train")}>① Train</button>
        <button className={mode === "play" && !soundcheck ? "on" : ""} onClick={() => bandmate.setMode("play")}>② Play</button>
      </div>
      <button className="primary" disabled={phase !== "idle"} onClick={() => void bandmate.start()}>
        {phase === "idle" ? "Start camera + sound" : phase === "starting" ? "Starting…" : "Running"}
      </button>
      <button aria-pressed={soundcheck} title="Check everything before a gig" onClick={() => (soundcheck ? bandmate.soundcheck.close() : bandmate.soundcheck.open())}>Soundcheck</button>
      {update && phase === "idle" && <button className="update" title="It takes a second. Until you press this, you keep the version you have." onClick={() => void bandmate.updateApp()}>New version: update</button>}
      <label>
        {control("key").label}
        <select value={settings.tonic} onChange={(e) => bandmate.controls.set("key", `${e.target.value} ${settings.mode}`)}>
          {TONICS.map((t) => <option key={t}>{t}</option>)}
        </select>
        <select value={settings.mode} onChange={(e) => bandmate.controls.set("key", `${settings.tonic} ${e.target.value}`)}>
          <option>major</option>
          <option>minor</option>
        </select>
      </label>
      <select className="meter" title="Time signature of the rhythms (changes on the next bar)" aria-label={control("time_signature").label} value={settings.meter} onChange={(e) => bandmate.controls.set("time_signature", e.target.value)}>
        {METERS.map((m) => <option key={m}>{m}</option>)}
      </select>
      <button
        className={`timing${settings.quant === "none" ? " instant" : ""}`}
        title="When a sign's change happens: right away, or in time on the next bar. Rhythms come in on the next 16th, in step with the bar. Chord loops always wait for the bar."
        onClick={() => bandmate.controls.set("chord_changes_land", settings.quant === "none" ? "next bar" : "right away")}
      >
        {settings.quant === "none" ? "⚡ Right away" : "⏱ Next bar"}
      </button>
      <TempoField />
      {!isMain && <span className="kbd" title="Switch sign sets in Train">Sign set: {vocab.name}</span>}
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
