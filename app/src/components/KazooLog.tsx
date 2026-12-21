import { useBandmate } from "../bandmate/context";
import { useAppStore, type KazooLogEntry } from "../state/store";

const LABEL: Record<KazooLogEntry["kind"], string> = {
  heard: "heard", wake: "name", command: "command", route: "how", tool: "did", reply: "said", confirm: "playing", error: "error",
};

/** What Kazoo heard, what it made of it and what it did, for checking why a command didn't work. */
export function KazooLog() {
  const bandmate = useBandmate();
  const log = useAppStore((s) => s.kazooLog);
  return (
    <details className="card kazoo-log" open>
      <summary>
        <h2>Kazoo log</h2>
        <button className="small" onClick={(e) => { e.preventDefault(); bandmate.clearKazooLog(); }}>Clear</button>
      </summary>
      <div className="log" aria-live="off">
        {log.length === 0 && <div className="muted">Nothing yet. Everything the microphone hears while Kazoo listens shows up here.</div>}
        {log.map((e) => (
          <div key={e.id} className={`k-${e.kind}`}>
            <span className="t">{e.t}</span> <span className="k">{LABEL[e.kind].padEnd(7)}</span> {e.text}
          </div>
        ))}
      </div>
    </details>
  );
}
