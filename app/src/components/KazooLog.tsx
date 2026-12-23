import type { ReactNode } from "react";
import { useBandmate } from "../bandmate/context";
import { exchanges, type Exchange, type KazooLogEntry, type KazooLogKind } from "../core/ai/kazooLog";
import { useAppStore } from "../state/store";

const STEP: Partial<Record<KazooLogKind, string>> = { heard: "heard", wake: "name", route: "how", tool: "did" };

/** The chat with Kazoo. The code it wrote, errors and how it understood you are folded away under each request. */
export function KazooLog() {
  const bandmate = useBandmate();
  const log = useAppStore((s) => s.kazooLog);
  const mode = useAppStore((s) => s.mode);
  return (
    <details key={mode} className="card kazoo-log" open={mode === "train"}>
      <summary>
        <h2>Kazoo log</h2>
        <button className="small" onClick={(e) => { e.preventDefault(); bandmate.clearKazooLog(); }}>Clear</button>
      </summary>
      <div className="log" aria-live="off">
        {log.length === 0 && <div className="muted">Nothing yet. What you ask Kazoo and what it answers show up here.</div>}
        {exchanges(log).map((x) => <Exchanged key={x.id} x={x} />)}
      </div>
    </details>
  );
}

function Exchanged({ x }: { x: Exchange }) {
  return (
    <div className="exchange">
      {x.asked !== null && <p className="asked"><span className="t">{x.t}</span> {x.asked}</p>}
      {x.answers.map((e) => <p key={e.id} className="answer"><span className="t">{e.t}</span> {e.text}</p>)}
      <Folded label={x.code.length > 1 ? `Code (${x.code.length})` : "Code"} entries={x.code}>
        {(e) => <>{e.part && <div className="muted">{e.t} {e.part}</div>}<pre>{e.text}</pre></>}
      </Folded>
      <Folded label={x.errors.length > 1 ? `Errors (${x.errors.length})` : "Error"} entries={x.errors} className="k-error">
        {(e) => <div><span className="t">{e.t}</span> {e.text}</div>}
      </Folded>
      <Folded label={x.asked === null ? "Heard, not for Kazoo" : "Details"} entries={x.steps}>
        {(e) => <div><span className="t">{e.t}</span> <span className="muted">{STEP[e.kind]}</span> {e.text}</div>}
      </Folded>
    </div>
  );
}

function Folded({ label, entries, className, children }: { label: string; entries: KazooLogEntry[]; className?: string; children: (e: KazooLogEntry) => ReactNode }) {
  if (!entries.length) return null;
  return (
    <details className={className}>
      <summary>{label}</summary>
      {entries.map((e) => <div key={e.id}>{children(e)}</div>)}
    </details>
  );
}
