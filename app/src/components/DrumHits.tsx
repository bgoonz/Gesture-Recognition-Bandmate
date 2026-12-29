import { useEffect, useState } from "react";
import { useBandmate } from "../bandmate/context";
import { EXAMPLES_WANTED, type HitTrigger } from "../core/drummer/triggers";
import { describeIntent } from "../core/intents/intents";
import { askFirst } from "../services/askFirst";
import { useAppStore } from "../state/store";
import { ActionPicker } from "./ActionPicker";
import { ControlField } from "./ControlField";
import { DrummerStatus } from "./DrummerStatus";

/** Train: hits and pads that do something. */
export function DrumHits() {
  const { drummer } = useBandmate();
  const on = useAppStore((s) => s.settings.hitTriggers);
  const { library, teaching } = useAppStore((s) => s.drummer);
  const learningPlaying = teaching?.what === "playing";

  return (
    <div className="card drum-hits">
      <h2>Drum hits</h2>
      <ControlField id="drum_triggers" />
      {(on || teaching) && (
        <>
          <DrummerStatus />
          {library.triggers.map((t) => <HitRow key={t.id} trigger={t} />)}
          <div className="row">
            <button className="primary" onClick={() => drummer.add()}>+ New hit</button>
            <span>
              {learningPlaying ? (
                <>
                  <span role="status">Play as you normally do, without your special hits: {teaching.sounds.length} heard</span>{" "}
                  <button className="small" onClick={() => drummer.stopTeaching()}>Cancel</button>
                </>
              ) : (
                <>
                  {library.playing.length > 0 && <button className="small" onClick={() => drummer.forgetPlaying()}>Forget normal playing</button>}{" "}
                  <button className="small" disabled={!!teaching} title="Play for 15 seconds, so that those sounds never set anything off" onClick={() => drummer.teach("playing")}>
                    {library.playing.length ? "Record normal playing again" : "Record normal playing"}
                  </button>
                </>
              )}
            </span>
          </div>
        </>
      )}
    </div>
  );
}

function HitRow({ trigger: t }: { trigger: HitTrigger }) {
  const { drummer } = useBandmate();
  const teaching = useAppStore((s) => (s.drummer.teaching?.id === t.id ? s.drummer.teaching : null));
  const busy = useAppStore((s) => !!s.drummer.teaching);
  const ready = useAppStore((s) => s.drummer.listening === "on");
  const heard = useAppStore((s) => (s.drummer.heard?.id === t.id ? s.drummer.heard.count : 0));
  const [lit, setLit] = useState(false);
  useEffect(() => {
    if (!heard) return;
    setLit(true);
    const timer = setTimeout(() => setLit(false), 600);
    return () => clearTimeout(timer);
  }, [heard]);

  const taught = [t.sounds.length > 0 && "sound taught", t.pad && `pad: note ${t.pad.note} on ${t.pad.port}`].filter(Boolean).join(", ");
  return (
    <div className={`hit-row${lit ? " hot" : ""}`}>
      <div className="row">
        <input type="text" aria-label="Name of the hit" value={t.name} onChange={(e) => drummer.update(t.id, { name: e.target.value })} />
        <select aria-label={`How ${t.name} is played`} value={t.times} onChange={(e) => drummer.update(t.id, { times: Number(e.target.value) as 1 | 2 })}>
          <option value={1}>one hit</option>
          <option value={2}>two quick hits</option>
        </select>
        <button className="small danger" onClick={async () => (!taught || (await askFirst(`Remove “${t.name}”?`))) && drummer.remove(t.id)}>Remove</button>
      </div>
      <div className="row">
        {teaching ? (
          <>
            <b role="status">{teaching.what === "pad" ? "Hit the pad once" : !ready ? "Get ready…" : `Make the hit ${EXAMPLES_WANTED} times, about one a second: ${teaching.sounds.length} of ${EXAMPLES_WANTED}`}</b>
            <button className="small" onClick={() => drummer.stopTeaching()}>Cancel</button>
          </>
        ) : (
          <>
            <span className="hint">{taught || "Not taught yet"} · plays: {describeIntent(t.intent)}</span>
            <span>
              <button className="small" disabled={busy} onClick={() => drummer.teach("sound", t.id)}>{t.sounds.length ? "Teach again" : "Teach the sound"}</button>{" "}
              <button className="small" disabled={busy} onClick={() => drummer.teach("pad", t.id)}>Use a MIDI pad</button>
            </span>
          </>
        )}
      </div>
      <details>
        <summary>What it plays</summary>
        <ActionPicker intent={t.intent} onPick={(intent) => drummer.update(t.id, { intent })} />
      </details>
    </div>
  );
}
