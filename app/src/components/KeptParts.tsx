import { useBandmate } from "../bandmate/context";
import { useAppStore } from "../state/store";

/** The parts Kazoo wrote that someone chose to keep. */
export function KeptParts() {
  const bandmate = useBandmate();
  const kept = useAppStore((s) => s.keptParts);
  if (!kept.length) return null;
  return (
    <>
      <h2 className="kept">Parts you kept</h2>
      {kept.map((p) => (
        <div className="opt" key={p.id}>
          <span>{p.name} <span className="kbd">{p.kind} · {p.meter}</span></span>
          <span>
            <button className="small" onClick={() => bandmate.playPart(p, "kept part")}>Play</button>{" "}
            <button className="small icon" aria-label={`Delete ${p.name}`} onClick={() => bandmate.forgetPart(p.id)}>🗑</button>
          </span>
        </div>
      ))}
    </>
  );
}
