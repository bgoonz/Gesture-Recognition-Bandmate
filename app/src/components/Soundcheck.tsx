import { useBandmate } from "../bandmate/context";
import { allOk, type Fix, type Line } from "../core/soundcheck/soundcheck";
import { useAppStore } from "../state/store";

const MARK = { ok: "✓", todo: "○", problem: "!" } as const;
const SAID = { ok: "ready", todo: "to do", problem: "needs fixing" } as const;

/** Before a gig: a tick or a fix for each thing, and then one large Play button. Shown beside the camera. */
export function Soundcheck() {
  const bandmate = useBandmate();
  const view = useAppStore((s) => s.soundcheck);
  if (!view) return null;
  const ready = allOk(view.lines);
  const left = view.lines.filter((l) => l.state !== "ok").length;
  return (
    <section className="card soundcheck" aria-label="Soundcheck">
      <div className="row">
        <h2>Soundcheck</h2>
        <button className="small" onClick={() => bandmate.soundcheck.close()}>Close</button>
      </div>
      <ol>
        {view.lines.map((l) => (
          <li key={l.id} className={l.state}>
            <span className="mark" role="img" aria-label={SAID[l.state]}>{MARK[l.state]}</span>
            <div>
              <b>{l.label}</b>
              <p>{l.text}</p>
              {l.id === "signs" && l.state !== "ok" && (
                <p className="chips">{view.signs.map((s, i) => <span key={i} className={`tag${s.shown ? " shown" : ""}`}>{s.shown && "✓ "}{s.name}</span>)}</p>
              )}
            </div>
            <Fixes line={l} />
          </li>
        ))}
      </ol>
      {ready
        ? <button className="play" onClick={() => bandmate.setMode("play")}>Play</button>
        : <button onClick={() => bandmate.setMode("play")}>Play anyway ({left} not ticked)</button>}
    </section>
  );
}

function Fixes({ line }: { line: Line }) {
  const bandmate = useBandmate();
  const buttons: Record<Fix, [label: string, act: () => void]> = {
    start: ["Start", () => void bandmate.start()],
    "play chord": [line.state === "todo" && line.fixes.length === 1 ? "Play a chord" : "Play it again", () => bandmate.soundcheck.playChord()],
    "heard it": ["Yes", () => bandmate.soundcheck.heard(true)],
    "heard nothing": ["No", () => bandmate.soundcheck.heard(false)],
    teach: ["Go to Train", () => bandmate.setMode("train")],
    settings: ["Settings", () => useAppStore.setState({ settingsOpen: true })],
    "save signs": ["Save to file", () => bandmate.exportVocabulary()],
    install: ["Install", () => void bandmate.offline.install()],
  };
  return (
    <span className="fixes">
      {line.fixes.map((f, i) => <button key={f} className={i === 0 && line.state !== "ok" ? "primary" : undefined} onClick={buttons[f][1]}>{buttons[f][0]}</button>)}
    </span>
  );
}
