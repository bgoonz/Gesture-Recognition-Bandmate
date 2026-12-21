import { useBandmate } from "../bandmate/context";
import { useAppStore } from "../state/store";

/** The parts Kazoo wrote that someone chose to keep. */
export function KeptParts() {
  const bandmate = useBandmate();
  const kept = useAppStore((s) => s.keptParts);
  if (!kept.length) return <p className="hint">None yet. Ask for one ("Kazoo, give me a funky bass line"), and if you like it say "keep this".</p>;
  return (
    <>
      {kept.map((p) => (
        <div className="opt" key={p.id}>
          <span>{p.name} <span className="kbd">{p.kind} · {p.meter}</span></span>
          <span>
            <button className="small" onClick={() => bandmate.playPart(p, "Settings")}>Play</button>{" "}
            <button className="small icon" aria-label={`Delete ${p.name}`} onClick={() => bandmate.forgetPart(p.id)}>🗑</button>
          </span>
        </div>
      ))}
    </>
  );
}
