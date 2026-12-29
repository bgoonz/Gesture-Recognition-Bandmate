import { useBandmate } from "../bandmate/context";
import { useHealthStore } from "../state/health";

const num = (n: number | null, unit = "") => (n === null ? "–" : `${n < 10 ? n.toFixed(1) : Math.round(n)}${unit}`);

/** For whoever is working out a problem: opened with the H key, never during a normal set. */
export function PerformanceNumbers() {
  const bandmate = useBandmate();
  const open = useHealthStore((s) => s.numbersOpen);
  const n = useHealthStore((s) => s.numbers);
  if (!open) return null;
  const rows: [string, string][] = n
    ? [
        ["Camera", `${num(n.cameraFps)} pictures/s, ${num(n.trackedFps)} looked at, ${num(n.skippedFps)} skipped`],
        ["Hand tracking", `${num(n.trackingMs.p50, " ms")} typical, ${num(n.trackingMs.p95, " ms")} slow`],
        ["Timed notes, 10 s", `${n.notes} sent, ${n.lateNotes} late (worst ${num(n.latestMs, " ms")})`],
        ["Music held up, 10 s", `${n.stalls} times, longest gap ${num(n.longestTickMs, " ms")}`],
        ["Page busy, 1 min", `${n.longFrames} times, longest ${num(n.longestFrameMs, " ms")}`],
        ["Logic's clock", n.clockJitterMs === null ? "not followed" : `uneven by ${num(n.clockJitterMs, " ms")}`],
        ["Stuck notes", String(n.stuckNotes)],
        ["Memory", num(n.memoryMB, " MB")],
        ...Object.entries(n.setup).map(([k, v]): [string, string] => [k[0].toUpperCase() + k.slice(1), String(v)]),
      ]
    : [];
  return (
    <aside className="numbers" aria-label="Performance numbers">
      <h2>{n ? `Health: ${n.level}${n.why ? `, ${n.why}` : ""}` : "The numbers appear once the camera has started."}</h2>
      <dl>
        {rows.map(([name, value]) => <div key={name}><dt>{name}</dt><dd>{value}</dd></div>)}
      </dl>
      <div className="row">
        <button className="small" onClick={() => void bandmate.diagnostics.save()}>Save diagnostics</button>
        <button className="small" onClick={() => bandmate.diagnostics.showNumbers(false)}>Close (H)</button>
      </div>
    </aside>
  );
}
