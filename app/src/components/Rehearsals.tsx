import { useCallback, useEffect, useState } from "react";
import { useBandmate } from "../bandmate/context";
import { dollars, summarize, type RehearsalSummary } from "../core/log/rehearsal";
import { askFirst } from "../services/askFirst";
import { listRehearsals, readRehearsal, type RehearsalInfo } from "../services/rehearsals";

const FEW = 5;

/** Past rehearsals: what fired, what Kazoo was asked, what the AI cost. */
export function Rehearsals() {
  const bandmate = useBandmate();
  const [open, setOpen] = useState(false);
  const [all, setAll] = useState<RehearsalInfo[]>([]);
  const [more, setMore] = useState(false);
  const refresh = useCallback(() => void listRehearsals().then(setAll, () => setAll([])), []);
  useEffect(() => {
    if (open) refresh();
  }, [open, refresh]);

  return (
    <details className="advanced" onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>Rehearsal log</summary>
      <p className="hint">Each time you press Start, the app writes down which signs fired, what you asked Kazoo, what it did, and what the AI cost. It stays in this browser, the last 30 times. Other talk near the microphone is only counted, not written down.</p>
      {!all.length && <p className="hint">Nothing yet.</p>}
      {(more ? all : all.slice(0, FEW)).map((r) => <Rehearsal key={r.id} info={r} onDeleted={refresh} />)}
      {all.length > FEW && !more && <button className="small" onClick={() => setMore(true)}>Show all {all.length}</button>}
      <p className="hint">Something went wrong? This saves the last ten minutes of performance numbers with this rehearsal's log, to look into later. No picture or sound.</p>
      <button onClick={() => void bandmate.diagnostics.save()}>Save diagnostics</button>
    </details>
  );
}

function Rehearsal({ info, onDeleted }: { info: RehearsalInfo; onDeleted: () => void }) {
  const bandmate = useBandmate();
  const [summary, setSummary] = useState<RehearsalSummary | null>(null);
  useEffect(() => {
    let current = true;
    void readRehearsal(info.id).then((entries) => current && setSummary(summarize(entries)), () => {});
    return () => void (current = false);
  }, [info]);
  const when = new Date(info.startedAt).toLocaleString([], { weekday: "short", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
  const now = bandmate.diagnostics.isCurrent(info.id);
  return (
    <div className="rehearsal">
      <div className="opt">
        <b>{when}{now ? " (now)" : ""}</b>
        <span>
          <button className="small" onClick={() => void bandmate.diagnostics.saveRehearsal(info.id)}>Save to file</button>
          {!now && <button className="small icon" aria-label={`Delete the rehearsal of ${when}`} onClick={async () => (await askFirst(`Delete the log of ${when}?`)) && void bandmate.diagnostics.deleteRehearsal(info.id).then(onDeleted)}>🗑</button>}
        </span>
      </div>
      {summary && (
        <p className="hint">
          {Math.round(summary.minutes)} min · {summary.signs.length ? summary.signs.slice(0, 4).map((s) => `${s.name} ×${s.times}`).join(", ") : "no signs"} · {summary.requests} for Kazoo · AI {dollars(summary.ai.cost)}{summary.ai.unknown ? ` + ${summary.ai.unknown} unknown` : ""}{summary.problems ? ` · ${summary.problems} problem${summary.problems === 1 ? "" : "s"}` : ""}
        </p>
      )}
    </div>
  );
}
