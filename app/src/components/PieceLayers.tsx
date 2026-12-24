import { useBandmate } from "../bandmate/context";
import { useAppStore } from "../state/store";

/** The piece Kazoo is building: one row per layer, with the Strudel it plays. */
export function PieceLayers() {
  const bandmate = useBandmate();
  useAppStore((s) => s.now); // republished whenever a layer starts, changes or stops
  const layers = bandmate.player.parts();
  const levels = bandmate.player.levels;
  if (!layers.length) return null;
  return (
    <div className="piece" aria-label="Kazoo's piece">
      {layers.map((p) => (
        <details key={p.id}>
          <summary>
            <span>{p.name}{levels[p.kind] !== 100 && <span className="kbd"> {levels[p.kind]}%</span>}</span>
            <button className="small" aria-label={`Stop ${p.name}`} onClick={() => bandmate.stopPart(p.kind)}>Stop</button>
          </summary>
          <pre>{p.code}</pre>
        </details>
      ))}
    </div>
  );
}
