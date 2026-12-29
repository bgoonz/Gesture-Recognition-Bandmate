import { useBandmate } from "../bandmate/context";
import { control } from "../core/controls/catalogue";
import { METERS } from "../core/music/meter";
import { TONICS } from "../core/music/theory";
import { useActiveVocabulary, useAppStore } from "../state/store";
import { TempoField } from "./TempoField";

/** Key, time signature, when changes land, tempo. */
export function SongControls() {
  const bandmate = useBandmate();
  const settings = useAppStore((s) => s.settings);
  const isMain = useAppStore((s) => s.activeId === s.library.mainId);
  const vocab = useActiveVocabulary();
  return (
    <>
      <label>
        {control("key").label}
        <select value={settings.tonic} onChange={(e) => bandmate.controls.set("key", `${e.target.value} ${settings.mode}`)}>
          {TONICS.map((t) => <option key={t}>{t}</option>)}
        </select>
        <select aria-label="Major or minor" value={settings.mode} onChange={(e) => bandmate.controls.set("key", `${settings.tonic} ${e.target.value}`)}>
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
    </>
  );
}

/** The same, to read and not to touch: what Play shows. */
export function SongValues() {
  const { tonic, mode, bpm } = useAppStore((s) => s.settings);
  const meter = useAppStore((s) => s.now.meter);
  const { following, bpm: logicBpm } = useAppStore((s) => s.midi);
  return <span className="song-values">{tonic} {mode} · {meter} · ♩ {following ? `${logicBpm} from Logic` : bpm}</span>;
}
